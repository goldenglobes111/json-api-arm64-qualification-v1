import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ValidationError
from sqlalchemy import and_, delete, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import (
    Album,
    Base,
    Comment,
    Photo,
    Post,
    Todo,
    User,
)
from app.schemas import (
    AlbumCreate,
    CommentCreate,
    PhotoCreate,
    PostCreate,
    TodoCreate,
    UserCreate,
)
from app.services.runtime_settings import default_page_size

router = APIRouter(prefix="/api")

PUBLIC_TABLES = ("users", "posts", "comments", "albums", "photos", "todos")

MODEL_MAP: dict[str, type[Base]] = {
    "users": User,
    "posts": Post,
    "comments": Comment,
    "albums": Album,
    "photos": Photo,
    "todos": Todo,
}

FILTER_COLS: dict[str, list[str]] = {
    "users": ["id", "name", "username", "email", "phone", "website"],
    "posts": ["id", "userId", "title"],
    "comments": ["id", "postId", "name", "email"],
    "albums": ["id", "userId", "title"],
    "photos": ["id", "albumId", "title", "url", "thumbnailUrl"],
    "todos": ["id", "userId", "title", "completed"],
}

SEARCH_COLS: dict[str, list[str]] = {
    "users": ["name", "username", "email"],
    "posts": ["title", "body"],
    "comments": ["name", "email", "body"],
    "albums": ["title"],
    "photos": ["title"],
    "todos": ["title"],
}

NESTED: dict[str, dict[str, str]] = {
    "users": {"posts": "userId", "albums": "userId", "todos": "userId"},
    "posts": {"comments": "postId"},
    "albums": {"photos": "albumId"},
}

CASCADE_MAP: dict[str, dict[str, Any]] = {
    "users": {"key": "userId", "children": ["posts", "albums", "todos"]},
    "posts": {"key": "postId", "children": ["comments"]},
    "albums": {"key": "albumId", "children": ["photos"]},
}

CREATE_SCHEMA_MAP: dict[str, type[BaseModel]] = {
    "users": UserCreate,
    "posts": PostCreate,
    "comments": CommentCreate,
    "albums": AlbumCreate,
    "photos": PhotoCreate,
    "todos": TodoCreate,
}


def _row_to_dict(row: Base) -> dict[str, Any]:
    serialized_row: dict[str, Any] = {}
    for column in row.__table__.columns:
        column_value = getattr(row, column.name)
        if column.name in ("address", "company") and isinstance(column_value, str):
            try:
                column_value = json.loads(column_value)
            except (json.JSONDecodeError, TypeError):
                pass
        if column.name == "completed":
            column_value = bool(column_value)
        serialized_row[column.name] = column_value
    return serialized_row


def _serialize_value(val: Any) -> Any:
    if isinstance(val, (dict, list)):
        return json.dumps(val)
    return val


async def _cascade_delete(db: AsyncSession, table: str, record_id: int) -> None:
    cascade = CASCADE_MAP.get(table)
    if not cascade:
        return
    foreign_key_name = cascade["key"]
    for child_table in cascade["children"]:
        child_model = MODEL_MAP[child_table]
        foreign_key_column = getattr(child_model, foreign_key_name, None)
        if foreign_key_column is None:
            continue
        child_rows = await db.execute(
            select(child_model.id).where(foreign_key_column == record_id)  # type: ignore[attr-defined]  # SQLAlchemy model class
        )
        child_ids = child_rows.scalars().all()
        for child_id in child_ids:
            await _cascade_delete(db, child_table, child_id)
        await db.execute(delete(child_model).where(foreign_key_column == record_id))


async def _parse_body(
    request: Request, table: str, *, exclude_unset: bool = False
) -> dict[str, Any]:
    body_bytes = await request.body()
    if len(body_bytes) > settings.MAX_BODY_SIZE:
        raise HTTPException(status_code=413, detail="Request body too large")

    try:
        body = json.loads(body_bytes)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON body") from None

    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Request body must be a JSON object")

    schema = CREATE_SCHEMA_MAP.get(table)
    if schema is not None:
        try:
            validated = schema(**body)
        except ValidationError as e:
            raise HTTPException(status_code=422, detail=e.errors(include_url=False)) from e
        return validated.model_dump(exclude_unset=exclude_unset)

    return body


async def _query_resources(
    db: AsyncSession,
    model: type[Base],
    table: str,
    params: dict[str, str],
    extra_conditions: list | None = None,
) -> list[dict[str, Any]]:
    filter_columns = FILTER_COLS.get(table, [])
    search_columns = SEARCH_COLS.get(table, [])

    page = params.pop("_page", None)
    limit = params.pop("_limit", None)
    start = params.pop("_start", None)
    end = params.pop("_end", None)
    sort_column = params.pop("_sort", None)
    order = params.pop("_order", None)
    search = params.pop("q", None)

    for pname, pval in [("_page", page), ("_limit", limit), ("_start", start), ("_end", end)]:
        if pval is not None:
            if pval == "":
                continue
            try:
                ival = int(pval)
                if not re.fullmatch(r"[0-9]+", pval) or ival > 2**53 - 1:
                    raise HTTPException(
                        status_code=400, detail=f"Invalid {pname}: must be a non-negative integer"
                    )
                if pname in ("_page", "_limit") and ival < 1:
                    raise HTTPException(
                        status_code=400, detail=f"Invalid {pname}: must be a positive integer"
                    )
            except ValueError:
                raise HTTPException(
                    status_code=400, detail=f"Invalid {pname}: must be a non-negative integer"
                ) from None

    conditions = list(extra_conditions or [])

    for column_name, filter_value in params.items():
        if column_name in filter_columns:
            column_attribute = getattr(model, column_name, None)
            if column_attribute is not None:
                if column_name == "completed":
                    conditions.append(column_attribute == (filter_value == "true"))
                else:
                    conditions.append(column_attribute == filter_value)

    if search and search_columns:
        search_conditions = []
        escaped_search = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        search_pattern = f"%{escaped_search}%"
        for search_column in search_columns:
            column_attribute = getattr(model, search_column, None)
            if column_attribute is not None:
                search_conditions.append(column_attribute.like(search_pattern, escape="\\"))
        if search_conditions:
            conditions.append(or_(*search_conditions))

    query = select(model)
    if conditions:
        query = query.where(and_(*conditions))

    if sort_column and sort_column in set(filter_columns + search_columns):
        column_attribute = getattr(model, sort_column, None)
        if column_attribute is not None:
            if order and order.lower() == "desc":
                query = query.order_by(column_attribute.desc())
            else:
                query = query.order_by(column_attribute.asc())

    if start is not None and start != "":
        start_val = int(start)
        if end is not None and end != "":
            end_val = int(end)
            if end_val < start_val:
                raise HTTPException(status_code=400, detail="Invalid range: _end must be >= _start")
            query = query.offset(start_val).limit(min(end_val - start_val, settings.MAX_PAGE_SIZE))
        else:
            query = query.offset(start_val).limit(settings.MAX_PAGE_SIZE)
    else:
        page_number = int(page) if page and page != "" else 1
        if limit and limit != "":
            page_limit = min(int(limit), settings.MAX_PAGE_SIZE)
        else:
            page_limit = min(await default_page_size(db), settings.MAX_PAGE_SIZE)
        query = query.offset((page_number - 1) * page_limit).limit(page_limit)

    result = await db.execute(query)
    rows = result.scalars().all()
    return [_row_to_dict(r) for r in rows]


@router.get("/{table}")
async def list_resources(
    request: Request,
    table: str,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    params = dict(request.query_params)
    model = MODEL_MAP[table]
    return await _query_resources(db, model, table, params)


@router.get("/{table}/{record_id}/{sub}")
async def get_nested(
    table: str,
    record_id: int,
    sub: str,
    request: Request,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> list[dict[str, Any]]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    parent_model = MODEL_MAP[table]
    result = await db.execute(select(parent_model).where(parent_model.id == record_id))  # type: ignore[attr-defined]  # SQLAlchemy model class
    parent = result.scalar_one_or_none()
    if parent is None:
        raise HTTPException(status_code=404, detail="Not Found")

    foreign_key_map = NESTED.get(table, {})
    if sub not in foreign_key_map:
        raise HTTPException(status_code=404, detail=f"No nested route '{sub}' under '{table}'")

    child_model = MODEL_MAP.get(sub)
    if child_model is None:
        raise HTTPException(status_code=404, detail=f"Unknown table: {sub}")

    foreign_key_name = foreign_key_map[sub]
    foreign_key_column = getattr(child_model, foreign_key_name, None)
    if foreign_key_column is None:
        raise HTTPException(status_code=404, detail=f"Unknown foreign key: {foreign_key_name}")

    params = dict(request.query_params)
    return await _query_resources(
        db, child_model, sub, params, extra_conditions=[foreign_key_column == record_id]
    )


@router.get("/{table}/{record_id}")
async def get_resource(
    table: str,
    record_id: int,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    model = MODEL_MAP[table]
    result = await db.execute(select(model).where(model.id == record_id))  # type: ignore[attr-defined]
    row = result.scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Not Found")
    return _row_to_dict(row)


# OpenAPI-only metadata: validation remains in _parse_body because the
# resource schema depends on the table path parameter.
RESOURCE_WRITE_BODY = {
    "requestBody": {
        "required": True,
        "description": (
            "JSON object for the selected table (users, posts, comments, albums, photos, "
            "or todos). Fields and types depend on the table; unknown fields are rejected. "
            "For related records, use an existing parent ID."
        ),
        "content": {
            "application/json": {
                "schema": {"type": "object"},
                "examples": {
                    "users": {"value": {"name": "Example User", "username": "exampleuser"}},
                    "posts": {"value": {"userId": 1, "title": "Example", "body": "Example body"}},
                    "comments": {
                        "value": {"postId": 1, "name": "Example", "body": "Example comment"}
                    },
                    "albums": {"value": {"userId": 1, "title": "Example album"}},
                    "photos": {
                        "value": {
                            "albumId": 1,
                            "title": "Example photo",
                            "url": "https://example.com/photo.jpg",
                        }
                    },
                    "todos": {"value": {"userId": 1, "title": "Example todo", "completed": False}},
                },
            }
        },
    }
}

RESOURCE_PATCH_BODY = {
    "requestBody": {
        "required": True,
        "description": "JSON object containing only fields to change in the selected table.",
        "content": {
            "application/json": {
                "schema": {"type": "object"},
                "examples": {
                    "users": {"value": {"name": "Updated name"}},
                    "posts": {"value": {"title": "Updated title"}},
                    "comments": {"value": {"body": "Updated comment"}},
                    "albums": {"value": {"title": "Updated album"}},
                    "photos": {"value": {"title": "Updated photo"}},
                    "todos": {"value": {"completed": True}},
                },
            }
        },
    }
}


@router.post("/{table}", status_code=201, openapi_extra=RESOURCE_WRITE_BODY)
async def create_resource(
    table: str,
    request: Request,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    body = await _parse_body(request, table)

    model = MODEL_MAP[table]
    col_names = {c.name for c in model.__table__.columns}
    insert_data = {k: _serialize_value(v) for k, v in body.items() if k in col_names and k != "id"}
    if body.get("id") is not None:
        insert_data["id"] = body["id"]

    record = model(**insert_data)
    db.add(record)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"Conflict: {table} record violates a unique or foreign key constraint",
        ) from exc
    await db.refresh(record)
    return _row_to_dict(record)


@router.put("/{table}/{record_id}", openapi_extra=RESOURCE_WRITE_BODY)
async def update_resource(
    table: str,
    record_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    body = await _parse_body(request, table, exclude_unset=False)

    model = MODEL_MAP[table]
    result = await db.execute(select(model).where(model.id == record_id))  # type: ignore[attr-defined]
    existing = result.scalar_one_or_none()
    if existing is None:
        raise HTTPException(status_code=404, detail="Not Found")

    merged = {**body, "id": record_id}
    col_names = {c.name for c in model.__table__.columns}
    update_data = {
        k: _serialize_value(v) for k, v in merged.items() if k in col_names and k != "id"
    }

    if update_data:
        try:
            await db.execute(update(model).where(model.id == record_id).values(**update_data))  # type: ignore[attr-defined]  # SQLAlchemy model class
            await db.commit()
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(
                status_code=409,
                detail=f"Conflict: {table} record violates a unique or foreign key constraint",
            ) from exc

    result = await db.execute(select(model).where(model.id == record_id))  # type: ignore[attr-defined]
    updated = result.scalar_one()
    return _row_to_dict(updated)


@router.patch("/{table}/{record_id}", openapi_extra=RESOURCE_PATCH_BODY)
async def patch_resource(
    table: str,
    record_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    body = await _parse_body(request, table, exclude_unset=True)

    model = MODEL_MAP[table]
    result = await db.execute(select(model).where(model.id == record_id))  # type: ignore[attr-defined]
    existing = result.scalar_one_or_none()
    if existing is None:
        raise HTTPException(status_code=404, detail="Not Found")

    existing_dict = _row_to_dict(existing)
    merged = {**existing_dict, **body, "id": record_id}
    col_names = {c.name for c in model.__table__.columns}
    update_data = {
        k: _serialize_value(v) for k, v in merged.items() if k in col_names and k != "id"
    }

    try:
        await db.execute(update(model).where(model.id == record_id).values(**update_data))  # type: ignore[attr-defined]  # SQLAlchemy model class
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"Conflict: {table} record violates a unique or foreign key constraint",
        ) from exc

    result = await db.execute(select(model).where(model.id == record_id))  # type: ignore[attr-defined]
    updated = result.scalar_one()
    return _row_to_dict(updated)


@router.delete("/{table}/{record_id}")
async def delete_resource(
    table: str,
    record_id: int,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> dict[str, Any]:
    if table not in PUBLIC_TABLES:
        raise HTTPException(status_code=404, detail=f"Unknown table: {table}")

    model = MODEL_MAP[table]
    result = await db.execute(select(model).where(model.id == record_id))  # type: ignore[attr-defined]
    existing = result.scalar_one_or_none()
    if existing is None:
        raise HTTPException(status_code=404, detail="Not Found")

    await _cascade_delete(db, table, record_id)
    await db.execute(delete(model).where(model.id == record_id))  # type: ignore[attr-defined]
    await db.commit()
    return {}
