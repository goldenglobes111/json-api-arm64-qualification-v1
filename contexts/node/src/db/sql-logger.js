'use strict';

/* v8 ignore start — Proxy trap handlers not tracked by V8 source-mapped coverage */
function wrapStatement(statement, sql) {
  return new Proxy(statement, {
    get(target, prop) {
      if (prop === 'run' || prop === 'get' || prop === 'all') {
        return (...params) => {
          console.error('[SQL]', sql, params.length ? JSON.stringify(params) : '');
          return target[prop](...params);
        };
      }
      return target[prop];
    },
  });
}

function wrapDb(raw) {
  return new Proxy(raw, {
    get(target, prop) {
      if (prop === 'exec') {
        return (sql) => {
          console.error('[SQL]', sql);
          /* v8 ignore next */
          return target.exec(sql);
        };
      }
      if (prop === 'prepare') {
        return (sql) => {
          const statement = target.prepare(sql);
          return wrapStatement(statement, sql);
        };
      }
      return target[prop];
    },
  });
}
/* v8 ignore stop */

module.exports = { wrapDb, wrapStmt: wrapStatement };
