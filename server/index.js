import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const SCHEMA = new URL('./schema.sql', import.meta.url);
const MAX_BODY = 4096;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const db = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'keycap',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'keycap',
  charset: 'utf8mb4',
  timezone: 'Z',
  connectionLimit: 5,
  connectTimeout: 5000,
  // MySQL 8.4의 기본 인증은 암호화된 연결이 필요하다. 인증서는 MySQL이 스스로 만든 것이라 검증하지 않는다.
  ssl: { rejectUnauthorized: false },
});

const cleanName = (name) => Array.from(typeof name === 'string' ? name.trim() : '').slice(0, 12).join('') || '익명';

const routes = {
  'GET /api/scores': async () => {
    const [rows] = await db.query('SELECT name, score, created_at FROM scores ORDER BY score DESC, id LIMIT 10');
    return rows;
  },
  'POST /api/scores': async ({ name, score }) => {
    if (!Number.isInteger(score) || score < 0 || score > 1000) throw new HttpError(400, 'invalid score');
    await db.execute('INSERT INTO scores (name, score, created_at) VALUES (?, ?, UTC_TIMESTAMP(3))', [cleanName(name), score]);
    return { ok: true };
  },
  // 사용된 코드의 이름과 시각만 공개한다
  'GET /api/founders': async () => {
    const [rows] = await db.query(
      'SELECT name, redeemed_at FROM redeem_codes WHERE redeemed_at IS NOT NULL ORDER BY redeemed_at LIMIT 50',
    );
    return rows;
  },
  'POST /api/redeem': async ({ code, name }) => {
    if (typeof code !== 'string' || !code.trim()) throw new HttpError(400, 'invalid code');
    // 한 번의 UPDATE라서 동시에 눌러도 한 명만 성공한다
    const [result] = await db.execute(
      'UPDATE redeem_codes SET redeemed_at = UTC_TIMESTAMP(3), name = ? WHERE code = ? AND redeemed_at IS NULL',
      [cleanName(name), code.trim()],
    );
    return { ok: result.affectedRows === 1 };
  },
};

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'too large');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object') return body;
  } catch {
    // 아래에서 400으로 응답한다
  }
  throw new HttpError(400, 'invalid json');
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function sendFile(req, res, pathname) {
  let path;
  try {
    path = normalize(decodeURIComponent(pathname));
  } catch {
    throw new HttpError(400, 'bad path');
  }
  if (path.includes('\0')) throw new HttpError(400, 'bad path');
  const file = join(DIST, path.endsWith('/') || path.endsWith('\\') ? 'index.html' : path);
  if (!file.startsWith(DIST)) throw new HttpError(404, 'not found');
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new HttpError(404, 'not found');
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname === '/healthz') return sendJson(res, 200, { ok: true });
    if (pathname.startsWith('/api/')) {
      const route = routes[`${req.method} ${pathname}`];
      if (!route) throw new HttpError(404, 'not found');
      return sendJson(res, 200, await route(req.method === 'POST' ? await readJson(req) : {}));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method not allowed');
    await sendFile(req, res, pathname);
  } catch (error) {
    if (!(error instanceof HttpError)) console.error(req.method, pathname, error.code || error.message);
    if (res.headersSent) return res.destroy();
    sendJson(res, error.status || 503, { error: error.status ? error.message : 'unavailable' });
  }
});

/** DB가 아직 안 떠 있어도 사이트는 먼저 열고, 붙을 때까지 다시 시도한다. */
async function prepareDatabase() {
  const statements = (await readFile(SCHEMA, 'utf8')).replace(/^--.*$/gm, '').split(';').filter((s) => s.trim());
  for (;;) {
    try {
      for (const statement of statements) await db.query(statement);
      console.log('database ready');
      return;
    } catch (error) {
      console.error('database not ready:', error.code || error.message);
      await new Promise((resolve) => setTimeout(resolve, 5000).unref());
    }
  }
}

const port = Number(process.env.PORT || 8080);
server.listen(port, () => console.log(`listening on ${port}`));
prepareDatabase();

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => db.end().finally(() => process.exit(0)));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
