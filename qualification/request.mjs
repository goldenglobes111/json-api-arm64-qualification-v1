const phase = process.argv[2], port = process.argv[3];
const base = 'http://127.0.0.1:' + port;
let ready = false;
for (let i = 0; i < 45; i++) {
  try {
    const response = await fetch(base + '/api/health', {signal: AbortSignal.timeout(2000)});
    const body = await response.json();
    if (response.ok && body.redis === 'connected') { ready = true; break; }
  } catch {}
  await new Promise(r => setTimeout(r, 1000));
}
if (!ready) throw Error('Redis health not ready');
const name = 'ARM64 qualification';
const req = phase === 'create' ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({name,username:'arm64-test',email:'arm64@example.test'})} : {};
const a = await fetch(base + (phase === 'create' ? '/api/users' : '/api/users/1'), req);
const data = await a.json();
if (a.status !== (phase === 'create' ? 201 : 200) || data.id !== 1 || data.name !== name || a.headers.get('X-RateLimit-Store') !== 'redis') throw Error('CRUD/Redis header contract failed');
const b = await fetch(base + '/api/users/1');
const accounting = response => {
  const limit = response.headers.get('X-RateLimit-Limit');
  const remaining = response.headers.get('X-RateLimit-Remaining');
  if (limit === null || remaining === null || !/^\d+$/.test(limit) || !/^\d+$/.test(remaining)) throw Error('Missing or invalid Redis accounting headers');
  return { limit: Number(limit), remaining: Number(remaining), count: Number(limit) - Number(remaining) };
};
const first = accounting(a), second = accounting(b);
const expectedFirstLimit = phase === 'create' ? 50 : 100;
if (b.status !== 200 || b.headers.get('X-RateLimit-Store') !== 'redis' ||
    first.limit !== expectedFirstLimit || second.limit !== 100 ||
    first.count !== 1 || second.count !== first.count + 1) {
  throw Error('Redis limit accounting failed: ' + JSON.stringify({phase, first, second}));
}
console.log('HTTP_REDIS_' + phase.toUpperCase() + '_PASS', a.status, data.id, JSON.stringify({first, second}));
