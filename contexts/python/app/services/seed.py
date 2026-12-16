import json
import time
from typing import Any, TypedDict, cast

import httpx
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Album, Comment, Photo, Post, Todo, User


class SeedPayload(TypedDict):
    users: list[dict[str, Any]]
    posts: list[dict[str, Any]]
    comments: list[dict[str, Any]]
    albums: list[dict[str, Any]]
    photos: list[dict[str, Any]]
    todos: list[dict[str, Any]]


async def fetch_seed_payload(base_url: str) -> SeedPayload:
    payload: dict[str, list[dict[str, Any]]] = {}
    async with httpx.AsyncClient(timeout=30.0) as client:
        for resource in ("users", "posts", "comments", "albums", "photos", "todos"):
            resp = await client.get(f"{base_url}/{resource}")
            resp.raise_for_status()
            value = resp.json()
            if not isinstance(value, list):
                raise ValueError(f"Invalid {resource} seed payload")
            payload[resource] = value
    return cast(SeedPayload, payload)


def _build_users(users_data: list[dict[str, Any]]) -> list[User]:
    return [
        User(
            id=user["id"],
            name=user.get("name"),
            username=user.get("username"),
            email=user.get("email"),
            phone=user.get("phone"),
            website=user.get("website"),
            address=json.dumps(user.get("address")) if user.get("address") else None,
            company=json.dumps(user.get("company")) if user.get("company") else None,
        )
        for user in users_data
    ]


def _build_posts(posts_data: list[dict[str, Any]]) -> list[Post]:
    return [
        Post(
            id=post["id"], userId=post.get("userId"), title=post.get("title"), body=post.get("body")
        )
        for post in posts_data
    ]


def _build_comments(comments_data: list[dict[str, Any]]) -> list[Comment]:
    return [
        Comment(
            id=comment["id"],
            postId=comment.get("postId"),
            name=comment.get("name"),
            email=comment.get("email"),
            body=comment.get("body"),
        )
        for comment in comments_data
    ]


def _build_albums(albums_data: list[dict[str, Any]]) -> list[Album]:
    return [
        Album(id=album["id"], userId=album.get("userId"), title=album.get("title"))
        for album in albums_data
    ]


def _build_photos(photos_data: list[dict[str, Any]]) -> list[Photo]:
    return [
        Photo(
            id=photo["id"],
            albumId=photo.get("albumId"),
            title=photo.get("title"),
            url=photo.get("url"),
            thumbnailUrl=photo.get("thumbnailUrl"),
        )
        for photo in photos_data
    ]


def _build_todos(todos_data: list[dict[str, Any]]) -> list[Todo]:
    return [
        Todo(
            id=todo["id"],
            userId=todo.get("userId"),
            title=todo.get("title"),
            completed=todo.get("completed", False),
        )
        for todo in todos_data
    ]


def add_seed_rows(db: AsyncSession, payload: SeedPayload) -> None:
    for user in _build_users(payload["users"]):
        db.add(user)
    for post in _build_posts(payload["posts"]):
        db.add(post)
    for comment in _build_comments(payload["comments"]):
        db.add(comment)
    for album in _build_albums(payload["albums"]):
        db.add(album)
    for photo in _build_photos(payload["photos"]):
        db.add(photo)
    for t_item in _build_todos(payload["todos"]):
        db.add(t_item)


async def apply_seed_payload(
    db: AsyncSession,
    payload: SeedPayload,
    *,
    commit: bool = True,
) -> None:
    for user in _build_users(payload["users"]):
        db.add(user)
    await db.flush()

    for post in _build_posts(payload["posts"]):
        db.add(post)
    for album in _build_albums(payload["albums"]):
        db.add(album)
    for t_item in _build_todos(payload["todos"]):
        db.add(t_item)
    await db.flush()

    for comment in _build_comments(payload["comments"]):
        db.add(comment)
    for photo in _build_photos(payload["photos"]):
        db.add(photo)
    await db.flush()

    if commit:
        await db.commit()


async def seed(db: AsyncSession) -> int:
    row = await db.execute(select(text("COUNT(*)")).select_from(User))
    count = row.scalar_one()
    if count > 0:
        print("[DB] Already seeded, skipping.")
        return 0

    seed_started_at = time.time()
    base = settings.SEED_API_BASE_URL

    payload = await fetch_seed_payload(base)
    await apply_seed_payload(db, payload)

    total = int((time.time() - seed_started_at) * 1000)
    print(f"[Seed] Seeding done in {total}ms")
    return (
        len(payload["users"])
        + len(payload["posts"])
        + len(payload["comments"])
        + len(payload["albums"])
        + len(payload["photos"])
        + len(payload["todos"])
    )
