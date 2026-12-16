'use strict';

const { performance } = require('node:perf_hooks');

function withRequestLogging(handler, enabled = process.env.HTTP_LOG_ENABLED !== 'false') {
  return (req, res) => {
    if (enabled) {
      const start = performance.now();
      let pathname;
      try {
        pathname = new URL(req.url, 'http://localhost').pathname;
      } catch {
        pathname = '[invalid-path]';
      }
      res.once('finish', () => {
        console.log(
          JSON.stringify({
            event: 'http_request',
            method: req.method,
            path: pathname,
            status: res.statusCode,
            duration_ms: Number((performance.now() - start).toFixed(2)),
          }),
        );
      });
    }
    return handler(req, res);
  };
}

module.exports = { withRequestLogging };
