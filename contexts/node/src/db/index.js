'use strict';

const { DatabaseSync } = require('node:sqlite');
const { dbPath, dbDebugSql, defaultPageSize, maxPageSize = 100 } = require('../config');
const { wrapDb } = require('./sql-logger');
const { WRITE_COLS } = require('./resource-fields');
const { runtimeConfig } = require('../config/runtime-config');

let db;
let wrappedDb;

function getDb() {
  if (!db) {
    const raw = new DatabaseSync(dbPath);
    raw.exec('PRAGMA journal_mode=WAL');
    raw.exec('PRAGMA foreign_keys=ON');
    db = raw;
  }
  return db;
}

function getWrappedDb() {
  if (!(runtimeConfig.get('debugSql') ?? dbDebugSql)) return getDb();
  if (!wrappedDb) wrappedDb = wrapDb(getDb());
  return wrappedDb;
}

function parseRow(table, row) {
  if (!row) return null;
  const parsedRow = { ...row };
  if ('address' in parsedRow && typeof parsedRow.address === 'string') {
    try {
      parsedRow.address = JSON.parse(parsedRow.address);
    } catch (_) {}
  }
  if ('company' in parsedRow && typeof parsedRow.company === 'string') {
    try {
      parsedRow.company = JSON.parse(parsedRow.company);
    } catch (_) {}
  }
  if ('completed' in parsedRow) {
    parsedRow.completed = Boolean(parsedRow.completed);
  }
  return parsedRow;
}

const TABLES = ['users', 'posts', 'comments', 'albums', 'photos', 'todos', 'settings'];

const FILTER_COLS = {
  users: ['id', 'name', 'username', 'email', 'phone', 'website'],
  posts: ['id', 'userId', 'title'],
  comments: ['id', 'postId', 'name', 'email'],
  albums: ['id', 'userId', 'title'],
  photos: ['id', 'albumId', 'title', 'url', 'thumbnailUrl'],
  todos: ['id', 'userId', 'title', 'completed'],
  settings: ['id', 'key', 'value', 'description'],
};

const SEARCH_COLS = {
  users: ['name', 'username', 'email'],
  posts: ['title', 'body'],
  comments: ['name', 'email', 'body'],
  albums: ['title'],
  photos: ['title'],
  todos: ['title'],
  settings: ['key', 'value', 'description'],
};

function buildWhere(table, query = {}, scope = {}) {
  const filters = {};
  let page, limit, start, end, sort, order, search;

  for (const [queryKey, queryValue] of Object.entries(query)) {
    switch (queryKey) {
      case '_page':
        page = parseInt(queryValue, 10);
        break;
      case '_limit':
        limit = parseInt(queryValue, 10);
        break;
      case '_start':
        start = parseInt(queryValue, 10);
        break;
      case '_end':
        end = parseInt(queryValue, 10);
        break;
      case '_sort':
        sort = queryValue;
        break;
      case '_order':
        order = queryValue;
        break;
      case 'q':
        search = queryValue;
        break;
      default:
        filters[queryKey] = queryValue;
        break;
    }
  }

  const filterColumns = FILTER_COLS[table] || [];
  const clauses = Object.keys(scope).map((key) => {
    if (!filterColumns.includes(key)) throw new Error('Invalid scope column');
    return `${key} = ?`;
  });
  const values = Object.values(scope);

  for (const [columnName, filterValue] of Object.entries(filters)) {
    const isKnownColumn = filterColumns.includes(columnName);
    if (isKnownColumn) {
      clauses.push(`${columnName} = ?`);
      values.push(columnName === 'completed' ? (filterValue === 'true' ? 1 : 0) : filterValue);
    }
  }

  const searchColumns = SEARCH_COLS[table] || [];
  if (search && searchColumns.length > 0) {
    const escapedSearch = search.replace(/[%_\\]/g, '\\$&');
    const searchClauses = searchColumns.map((columnName) => `${columnName} LIKE ? ESCAPE '\\'`);
    const searchPattern = `%${escapedSearch}%`;
    clauses.push(`(${searchClauses.join(' OR ')})`);
    for (const _ of searchColumns) values.push(searchPattern);
  }

  const hasClauses = clauses.length > 0;
  let sql = `SELECT * FROM ${table}`;
  if (hasClauses) {
    sql += ' WHERE ' + clauses.join(' AND ');
  }

  const sortableColumns = [...new Set([...filterColumns, ...searchColumns])];
  const safeSort = sort && sortableColumns.includes(sort) ? sort : null;
  if (safeSort) {
    const sortDirection =
      order && ['asc', 'desc'].includes(order.toLowerCase()) ? order.toUpperCase() : 'ASC';
    sql += ` ORDER BY "${safeSort}" ${sortDirection}`;
  }
  const hasPage = page !== undefined;
  const hasLimit = limit !== undefined;
  if (start !== undefined) {
    const rangeLimit =
      end !== undefined ? Math.max(0, Math.min(end - start, maxPageSize)) : maxPageSize;
    sql += ` LIMIT ${rangeLimit} OFFSET ${start}`;
  } else if (hasPage || hasLimit || (TABLES.includes(table) && table !== 'settings')) {
    const pageNumber = hasPage ? page : 1;
    const pageLimit = Math.min(
      hasLimit ? limit : (runtimeConfig.get('defaultPageSize') ?? defaultPageSize),
      maxPageSize,
    );
    sql += ` LIMIT ${pageLimit} OFFSET ${(pageNumber - 1) * pageLimit}`;
  }

  return { sql, values };
}

function listAll(table, query = {}, scope = {}) {
  const database = getWrappedDb();
  const { sql, values } = buildWhere(table, query, scope);
  const rows = database.prepare(sql).all(...values);
  return rows.map((r) => parseRow(table, r));
}

function getOne(table, id) {
  const database = getWrappedDb();
  const row = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  return parseRow(table, row);
}

function validateWriteColumns(table, data) {
  const allowed = WRITE_COLS[table];
  if (!allowed || Object.keys(data).some((key) => !allowed.includes(key))) {
    throw new Error('Unknown resource field');
  }
}

function insertOne(table, data) {
  validateWriteColumns(table, data);
  const database = getWrappedDb();
  const insertColumns = Object.keys(data);
  const placeholders = insertColumns.map(() => '?').join(',');
  const insertValues = insertColumns.map((columnName) => {
    if (typeof data[columnName] === 'object' && data[columnName] !== null)
      return JSON.stringify(data[columnName]);
    if (typeof data[columnName] === 'boolean') return data[columnName] ? 1 : 0;
    return data[columnName];
  });
  const sql = insertColumns.length
    ? `INSERT INTO ${table} (${insertColumns.join(',')}) VALUES (${placeholders})`
    : `INSERT INTO ${table} DEFAULT VALUES`;
  const result = database.prepare(sql).run(...insertValues);
  return getOne(table, result.lastInsertRowid);
}

function updateOne(table, id, data, replace = false) {
  validateWriteColumns(table, data);
  const database = getWrappedDb();
  const existing = getOne(table, id);
  if (!existing) return null;
  const defaults = Object.fromEntries(
    WRITE_COLS[table]
      .filter((key) => key !== 'id')
      .map((key) => [key, key === 'completed' ? false : null]),
  );
  const merged = replace ? { ...defaults, ...data, id } : { ...existing, ...data, id };
  const updateColumns = Object.keys(merged).filter((columnName) => columnName !== 'id');
  const setClauses = updateColumns.map((columnName) => `${columnName} = ?`).join(', ');
  const updateValues = updateColumns.map((columnName) => {
    if (typeof merged[columnName] === 'object' && merged[columnName] !== null)
      return JSON.stringify(merged[columnName]);
    if (typeof merged[columnName] === 'boolean') return merged[columnName] ? 1 : 0;
    return merged[columnName] ?? null;
  });
  database.prepare(`UPDATE ${table} SET ${setClauses} WHERE id = ?`).run(...updateValues, id);
  return getOne(table, id);
}

const CASCADE_MAP = {
  users: { key: 'userId', children: ['posts', 'albums', 'todos'] },
  posts: { key: 'postId', children: ['comments'] },
  albums: { key: 'albumId', children: ['photos'] },
};

function deleteTree(database, table, id) {
  const cascade = CASCADE_MAP[table];
  if (cascade) {
    for (const child of cascade.children) {
      const rows = database.prepare(`SELECT id FROM ${child} WHERE ${cascade.key} = ?`).all(id);
      for (const row of rows) deleteTree(database, child, row.id);
    }
  }
  database.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
}

function deleteOne(table, id) {
  const database = getWrappedDb();
  const existing = getOne(table, id);
  if (!existing) return null;
  database.exec('SAVEPOINT delete_resource');
  try {
    deleteTree(database, table, id);
    database.exec('RELEASE delete_resource');
  } catch (err) {
    database.exec('ROLLBACK TO delete_resource; RELEASE delete_resource');
    throw err;
  }
  return existing;
}

function nextId(table) {
  const database = getWrappedDb();
  const row = database.prepare(`SELECT MAX(id) as m FROM ${table}`).get();
  const m = row.m ?? 0;
  return m + 1;
}

module.exports = {
  getDb,
  getWrappedDb,
  buildWhere,
  listAll,
  getOne,
  insertOne,
  updateOne,
  deleteOne,
  nextId,
  TABLES,
};
