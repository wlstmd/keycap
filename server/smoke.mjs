// 배포 전 점검: 실제 MySQL에 붙은 서버를 상대로 API와 정적 파일을 확인한다.
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';

const base = process.argv[2];
const db = await mysql.createConnection({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  ssl: { rejectUnauthorized: false },
});
const get = (path) => fetch(base + path);
const post = (path, body) => fetch(base + path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

for (let i = 0; (await get('/api/scores').catch(() => null))?.status !== 200; i++) {
  assert(i < 60, 'api did not become ready');
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

const html = await (await get('/')).text();
for (const [path] of html.matchAll(/\/assets\/[^"]+/g)) assert.equal((await get(path)).status, 200, path);
assert.equal((await get('/images/logo.png')).status, 200);
for (const path of ['/server/index.js', '/..%2fserver%2findex.js', '/..%5cserver%5cindex.js', '/%2e%2e/package.json', '/nope'])
  assert.equal((await get(path)).status, 404, path);

assert.deepEqual(await (await get('/api/scores')).json(), []);
for (const [name, score] of [['철수', 40], [' 가나다라마바사아자차카타파하 ', 90], ['', 7], ["'; DROP TABLE scores; --", 41], ['🎹', 40]])
  assert.equal((await post('/api/scores', { name, score })).status, 200);
for (const score of [-1, 1001, 1.5, '50', null]) assert.equal((await post('/api/scores', { name: 'x', score })).status, 400);
assert.equal((await post('/api/scores', 'nope')).status, 400);
assert.equal((await post('/api/scores', { name: 'x'.repeat(5000), score: 1 })).status, 413);
const scores = await (await get('/api/scores')).json();
assert.deepEqual(scores.map((s) => [s.name, s.score]), [['가나다라마바사아자차카타', 90], ["'; DROP TABL", 41], ['철수', 40], ['🎹', 40], ['익명', 7]]);
assert(Math.abs(Date.now() - new Date(scores[0].created_at)) < 60_000, 'time is UTC');

await db.query("INSERT INTO redeem_codes (code) VALUES ('SMOKE-A'), ('SMOKE-B')");
assert.deepEqual(await (await get('/api/founders')).json(), [], 'unused codes stay private');
const redeem = async (code, name) => (await (await post('/api/redeem', { code, name })).json()).ok;
assert.equal(await redeem('smoke-a', '영희'), false);
assert.equal(await redeem('NOPE', '영희'), false);
const race = await Promise.all(Array.from({ length: 20 }, () => redeem(' SMOKE-A ', '영희')));
assert.equal(race.filter(Boolean).length, 1, 'a code works once');
assert.deepEqual((await (await get('/api/founders')).json()).map((f) => f.name), ['영희']);
console.log('smoke ok');
await db.end();
