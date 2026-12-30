/** Local-only Web App host: serves the original React UI and bridges actions to LessonService. */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRuntime, exportDirSaveDialog } from './runtime.js';
import { runLessonLine } from '../lib/command.js';
import { ACTION_NAMES } from '../lib/actions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAX_READ_BYTES = 25 * 1024 * 1024;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

const STATIC = new Map([
  ['/', path.join(root, 'src', 'index.html')],
  ['/index.html', path.join(root, 'src', 'index.html')],
  ['/host.js', path.join(root, 'src', 'host.js')],
  ['/host.css', path.join(root, 'src', 'host.css')],
  ['/vendor/react.js', path.join(root, 'src', 'vendor', 'react.js')],
  ['/dist/client.js', path.join(root, 'dist', 'client.js')],
  ['/icon.svg', path.join(root, 'icon.svg')],
]);

function mimeOf(fileName) {
  return MIME[path.extname(fileName).toLowerCase()] || 'application/octet-stream';
}

function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'access-control-allow-origin': '*',
    ...extra,
  });
  res.end(buf);
}

function isLocal(req) {
  const addr = String(req.socket?.remoteAddress ?? '');
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) throw new Error('请求体过大');
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

export function createServer({ dataRoot, runtime = null, port = Number(process.env.PORT || process.env.THREE_PODIUM_PORT || 17890) } = {}) {
  const rt = runtime ?? createRuntime({ dataRoot, saveDialog: exportDirSaveDialog(dataRoot) });
  const server = http.createServer(async (req, res) => {
    try {
      if (!isLocal(req)) return send(res, 403, { ok: false, code: 'local-only' });
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'content-type',
        });
        return res.end();
      }
      const url = new URL(req.url, 'http://127.0.0.1');
      const route = url.pathname;

      if (route === '/api/paths' && req.method === 'GET') {
        return send(res, 200, { ok: true, data: { dataRoot: rt.dataRoot, actions: ACTION_NAMES.length } });
      }

      if (route === '/api/lesson' && req.method === 'POST') {
        const body = await readJson(req);
        const line = typeof body.line === 'string'
          ? body.line
          : `/lesson ${String(body.action ?? '')} ${JSON.stringify(body.payload ?? {})}`;
        const result = await runLessonLine(rt.service, line);
        return send(res, 200, result);
      }

      if (route === '/api/workspace/read-bytes' && req.method === 'GET') {
        const target = url.searchParams.get('path') || '';
        if (!path.isAbsolute(target)) return send(res, 400, { ok: false, code: 'absolute-path-required' });
        const stat = await fs.stat(target).catch(() => null);
        if (!stat?.isFile() || stat.size > MAX_READ_BYTES) return send(res, 404, { ok: false, code: 'not-found' });
        const bytes = await fs.readFile(target);
        return send(res, 200, { data: bytes.toString('base64'), mediaType: mimeOf(target) });
      }

      if (route === '/api/download' && req.method === 'GET') {
        const target = path.resolve(url.searchParams.get('path') || '');
        if (!target.startsWith(rt.dataRoot + path.sep)) return send(res, 403, { ok: false, code: 'outside-data-root' });
        const stat = await fs.stat(target).catch(() => null);
        if (!stat?.isFile()) return send(res, 404, { ok: false, code: 'not-found' });
        const bytes = await fs.readFile(target);
        return send(res, 200, bytes, mimeOf(target), {
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(target))}`,
        });
      }

      if (req.method === 'GET' && STATIC.has(route)) {
        const file = STATIC.get(route);
        const bytes = await fs.readFile(file);
        return send(res, 200, bytes, mimeOf(file));
      }

      return send(res, 404, { ok: false, code: 'not-found', route });
    } catch (error) {
      return send(res, 500, { ok: false, code: 'server-error', message: String(error?.message ?? error) });
    }
  });

  return { server, runtime: rt, port };
}

async function start() {
  const { server, runtime, port } = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  console.log(`三尺讲台 WorkBuddy 版已启动：http://127.0.0.1:${server.address().port}/`);
  console.log(`数据目录：${runtime.dataRoot}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await start();
