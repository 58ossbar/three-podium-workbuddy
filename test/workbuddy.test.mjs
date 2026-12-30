import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMcpHandler } from '../bin/mcp.js';
import { createServer } from '../bin/serve.js';
import { createRuntime, exportDirSaveDialog, modelConfigFromEnv } from '../bin/runtime.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function tempDataRoot() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'twb-'));
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('MCP handshake lists the full action tool and enforces Agent read-only boundaries', async () => {
  const dataRoot = await tempDataRoot();
  const handler = createMcpHandler({ runtime: createRuntime({ dataRoot, saveDialog: async () => '' }) });

  const init = await handler.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'three-podium-workbuddy');
  assert.equal(init.result.capabilities.tools.listChanged, false);

  const list = await handler.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const names = list.result.tools.map((tool) => tool.name);
  assert.deepEqual(names, ['lesson_workbench', 'workbench_url']);
  assert.match(list.result.tools[0].description, /gradebookimport/);
  assert.match(list.result.tools[0].description, /mindmapexport/);
  assert.doesNotMatch(list.result.tools[0].description, /DSH 已配置模型/);

  const url = await handler.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'workbench_url', arguments: {} } });
  assert.equal(url.result.isError, false);
  assert.equal(JSON.parse(url.result.content[0].text).data.url, 'http://127.0.0.1:17890/');

  const created = await handler.handle({
    jsonrpc: '2.0', id: 4, method: 'tools/call',
    params: { name: 'lesson_workbench', arguments: { action: 'create', payload: { packId: 'undergrad-lecture', fields: { name: 'C语言程序设计', term: '2026-2027-1' } } } },
  });
  assert.equal(created.result.isError, false);
  const course = JSON.parse(created.result.content[0].text).data;
  assert.ok(course.id);

  const got = await handler.handle({
    jsonrpc: '2.0', id: 5, method: 'tools/call',
    params: { name: 'lesson_workbench', arguments: { action: 'get', payload: { courseId: course.id } } },
  });
  assert.equal(JSON.parse(got.result.content[0].text).data.course.fields.name, 'C语言程序设计');

  for (const args of [
    { action: 'security', payload: { op: 'set', patch: { aiNetwork: false } } },
    { action: 'mindmapexport', payload: { courseId: course.id } },
    { action: 'reporttemplatesave', payload: { template: {} } },
  ]) {
    const blocked = await handler.handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'lesson_workbench', arguments: args } });
    assert.equal(blocked.result.isError, true);
    assert.equal(JSON.parse(blocked.result.content[0].text).code, 'security-write-blocked');
  }

  const unknown = await handler.handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'nope', arguments: {} } });
  assert.equal(unknown.error.code, -32602);
  const badMethod = await handler.handle({ jsonrpc: '2.0', id: 8, method: 'resources/list' });
  assert.equal(badMethod.error.code, -32601);
});

test('local Web App serves the original UI and bridges actions through /api/lesson', async () => {
  const dataRoot = await tempDataRoot();
  const { server } = createServer({ dataRoot, port: 0 });
  const base = await listen(server);
  try {
    const html = await (await fetch(base + '/')).text();
    assert.match(html, /window\.__ModuleLoader__/);
    assert.match(html, /\/dist\/client\.js/);
    assert.match(html, /\/vendor\/react\.js/);

    for (const asset of ['/host.js', '/host.css', '/vendor/react.js', '/dist/client.js', '/icon.svg']) {
      const res = await fetch(base + asset);
      assert.equal(res.status, 200, asset);
      assert.ok((await res.arrayBuffer()).byteLength > 0, asset);
    }

    const pathsRes = await fetch(base + '/api/paths');
    assert.equal(pathsRes.headers.get('access-control-allow-origin'), '*');
    const paths = await pathsRes.json();
    assert.equal(paths.data.dataRoot, dataRoot);
    assert.ok(paths.data.actions >= 84);
    const preflight = await fetch(base + '/api/lesson', { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);

    const lesson = await (await fetch(base + '/api/lesson', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'create', payload: { packId: 'undergrad-lecture', fields: { name: '数据结构', term: '2026-2027-1' } } }),
    })).json();
    const parsed = JSON.parse(lesson.text);
    assert.equal(parsed.ok, true, parsed.message);
    assert.equal(parsed.data.fields.name, '数据结构');

    const sample = path.join(dataRoot, 'sample.txt');
    await fs.writeFile(sample, '三尺讲台', 'utf8');
    const bytes = await (await fetch(base + '/api/workspace/read-bytes?path=' + encodeURIComponent(sample))).json();
    assert.equal(Buffer.from(bytes.data, 'base64').toString('utf8'), '三尺讲台');

    const other = await (await fetch(base + '/api/workspace/read-bytes?path=' + encodeURIComponent(path.join(root, 'package.json')))).json();
    assert.equal(JSON.parse(Buffer.from(other.data, 'base64').toString('utf8')).name, 'three-podium-workbuddy');

    const dl = await fetch(base + '/api/download?path=' + encodeURIComponent(path.join(dataRoot, '..', 'package.json')));
    assert.equal(dl.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('host adapters read WorkBuddy model env and save exports without overwriting', async () => {
  const config = modelConfigFromEnv({
    WORKBUDDY_MODEL_BASE_URL: 'https://example.test/v1',
    WORKBUDDY_MODEL_API_KEY: 'k',
    WORKBUDDY_MODEL_NAME: 'm',
  });
  assert.equal(config.model, 'm');
  assert.equal(modelConfigFromEnv({}), null);

  const dataRoot = await tempDataRoot();
  const save = exportDirSaveDialog(dataRoot);
  const first = await save({ fileName: '讲义.docx' });
  await fs.writeFile(first, 'v1');
  const second = await save({ fileName: '讲义.docx' });
  assert.equal(path.basename(second), '讲义 (2).docx');
  assert.equal(await fs.readFile(first, 'utf8'), 'v1');
});

test('WorkBuddy asset manifests are complete and self-consistent', async () => {
  const readJson = async (rel) => JSON.parse(await fs.readFile(path.join(root, rel), 'utf8'));
  const meta = await readJson('connector/connector-meta.json');
  assert.equal(meta.source, 'three-podium');
  assert.equal(meta.type, 'mcp');
  assert.ok(meta.examples_zh.length >= 2);
  assert.ok(meta.examples_en.length >= 2);

  const connectorMcp = await readJson('connector/mcp.json');
  assert.equal(Object.keys(connectorMcp.mcpServers).length, 1);
  assert.equal(connectorMcp.mcpServers['three-podium'].type, 'stdio');

  const plugin = await readJson('.codebuddy-plugin/plugin.json');
  assert.equal(plugin.name, 'three-podium-workbuddy');
  assert.equal(plugin.mcpServers, './mcp.json');
  assert.equal(plugin.extensions['ai.workbuddy'].connectors[0].name, 'three-podium');
  const pluginMcp = await readJson('mcp.json');
  assert.match(pluginMcp.mcpServers['three-podium'].args[0], /\$\{PLUGIN_ROOT\}/);
  assert.deepEqual(Object.keys(pluginMcp.mcpServers['three-podium']).sort(), ['args', 'command', 'cwd', 'env', 'type']);

  const ext = await readJson('extension/extension.json');
  assert.equal(ext.id, 'three-podium-workbuddy');
  assert.equal(ext.service.entry, './server/index.cjs');
  assert.equal(ext.ui.entry.url, './ui/index.html');

  const skill = await fs.readFile(path.join(root, 'skills/lesson-prep/SKILL.md'), 'utf8');
  const connectorSkill = await fs.readFile(path.join(root, 'connector/skills/lesson-prep/SKILL.md'), 'utf8');
  assert.equal(skill, connectorSkill);
  assert.match(skill, /^---\nname: lesson-prep/);

  for (const rel of [
    'icon.svg', 'connector/icon.svg', 'ai.workbuddy/assets/icon.svg', 'extension/assets/icon.svg',
    'dist/client.js', 'lib/service.js', 'packs/undergrad-lecture/pack.json',
  ]) {
    await fs.access(path.join(root, rel));
  }
});

test('distribution assets support npm publish, platform Connector and offline one-click install', async () => {
  const readJson = async (rel) => JSON.parse(await fs.readFile(path.join(root, rel), 'utf8'));
  const pkg = await readJson('package.json');
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.bin['three-podium-workbuddy'], 'bin/mcp.js');
  assert.equal(pkg.publishConfig.access, 'public');
  assert.ok(pkg.files.includes('dist/client.js'));

  const connectorMcp = await readJson('connector/mcp.json');
  const server = connectorMcp.mcpServers['three-podium'];
  assert.equal(Object.keys(connectorMcp.mcpServers).length, 1);
  assert.equal(server.command, 'npx');
  assert.equal(server.runtime.type, 'node');
  assert.ok(server.args.some((arg) => arg.includes('three-podium-workbuddy@')));
  assert.equal(server.env, undefined);
  assert.equal((await readJson('connector/connector-meta.json')).auth_mode, undefined);
  assert.equal((await readJson('connector/connector-meta.json')).minWorkbuddyVersion, '5.0.0');

  const cmd = await fs.readFile(path.join(root, 'install.cmd'), 'utf8');
  assert.match(cmd, /install-local\.mjs/);
  const mcp = await fs.readFile(path.join(root, 'bin/mcp.js'), 'utf8');
  assert.match(mcp, /^#!\/usr\/bin\/env node/);
  for (const rel of ['scripts/install-local.mjs', 'scripts/make-dist.mjs', 'extension/server/index.cjs']) {
    await fs.access(path.join(root, rel));
  }
});

test('pdfsave renders a Chinese-named PDF through the WorkBuddy action bridge', async () => {
  const dataRoot = await tempDataRoot();
  const handler = createMcpHandler({ runtime: createRuntime({ dataRoot }) });
  const html = '<html><head><meta charset="utf-8"></head><body><h1>三尺讲台</h1><p>计科2601 成绩分析</p></body></html>';
  const res = await handler.handle({
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'lesson_workbench', arguments: { action: 'pdfsave', payload: { html, fileName: '学校报告.pdf' } } },
  });
  const out = JSON.parse(res.result.content[0].text);
  assert.equal(out.ok, true, out.message);
  assert.equal(out.data.fileName, '学校报告.pdf');
  assert.ok(Buffer.from(out.data.base64, 'base64').subarray(0, 5).equals(Buffer.from('%PDF-')));
});

test('stdio MCP releases its loopback Web App and exits when stdin closes', async () => {
  const dataRoot = await tempDataRoot();
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [path.join(root, 'bin/mcp.js')], {
    env: { ...process.env, THREE_PODIUM_PORT: '0', THREE_PODIUM_DATA_ROOT: dataRoot },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n');
  child.stdin.end();

  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error('stdio MCP did not exit after stdin closed')); }, 8000);
    child.once('error', (err) => { clearTimeout(timer); reject(err); });
    child.once('exit', (exitCode) => { clearTimeout(timer); resolve(exitCode); });
  });
  assert.equal(code, 0);
  const init = JSON.parse(stdout.trim().split(/\r?\n/)[0]);
  assert.equal(init.result.serverInfo.name, 'three-podium-workbuddy');
});
