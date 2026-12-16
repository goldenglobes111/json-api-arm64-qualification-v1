import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const { withRequestLogging } = createRequire(import.meta.url)('../../src/server/request-log.js');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('HTTP request logging', () => {
  it.each([200, 201, 404, 429, 500])(
    'logs completed HTTP %i once, without query, headers or body',
    (status) => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      vi.stubEnv('HTTP_LOG_ENABLED', 'true');
      const req = {
        method: 'POST',
        url: '/api/users?token=query-marker',
        headers: { authorization: 'header-marker' },
        body: 'body-marker',
      };
      const res = Object.assign(new EventEmitter(), { statusCode: status });
      const handler = vi.fn(() => 'result');
      expect(withRequestLogging(handler)(req, res)).toBe('result');
      expect(handler).toHaveBeenCalledWith(req, res);
      expect(log).not.toHaveBeenCalled();
      res.emit('finish');
      res.emit('finish');
      expect(log).toHaveBeenCalledTimes(1);
      const entry = JSON.parse(log.mock.calls[0][0]);
      expect(entry).toEqual({
        event: 'http_request',
        method: 'POST',
        path: '/api/users',
        status,
        duration_ms: expect.any(Number),
      });
      expect(entry.duration_ms).toBeGreaterThanOrEqual(0);
      expect(log.mock.calls[0][0]).not.toContain('marker');
    },
  );

  it('can be disabled without changing the handler', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubEnv('HTTP_LOG_ENABLED', 'false');
    const res = new EventEmitter();
    const handler = vi.fn();
    const req = { method: 'GET', url: '/health' };
    withRequestLogging(handler)(req, res);
    res.emit('finish');
    expect(handler).toHaveBeenCalledWith(req, res);
    expect(log).not.toHaveBeenCalled();
  });

  it('does not log malformed request targets verbatim', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const req = { method: 'GET', url: 'http://[' };
    const res = Object.assign(new EventEmitter(), { statusCode: 400 });
    withRequestLogging(() => {}, true)(req, res);
    res.emit('finish');
    expect(JSON.parse(log.mock.calls[0][0]).path).toBe('[invalid-path]');
  });
});
