#!/usr/bin/env node
/** MCP stdio server exposing the complete 三尺讲台 action surface to WorkBuddy. */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createRuntime, exportDirSaveDialog } from './runtime.js';
import { runLessonAction } from '../lib/actions.js';
import { LESSON_TOOL_DESCRIPTION, LESSON_TOOL_NAME } from '../lib/tool.js';

const PROTOCOL_VERSION = '2024-11-05';
const pkg = createRequire(import.meta.url)('../package.json');

export function createMcpHandler({ runtime = null, webAppUrl = 'http://127.0.0.1:17890/' } = {}) {
  const rt = runtime ?? createRuntime({ saveDialog: async () => '' });
  const description = LESSON_TOOL_DESCRIPTION
    .replaceAll('DSH 已配置模型', 'WorkBuddy 已配置模型')
    + ' 另支持 mindmapexport（导出活教材思维导图）、reporttemplatesave / reporttemplatedelete / reporttemplateexport（学校报告模板配置）；这四项受 Agent 只读安全边界限制，需在本地 Web App 中由老师本人操作。';

  const tools = [
    {
      name: LESSON_TOOL_NAME,
      description,
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', description: '要执行的动作，见工具描述中的 action 列表。' },
          payload: { type: 'object', additionalProperties: true, description: '动作参数，例如 {"courseId":"c-1","baseRevision":3}。' },
        },
        required: ['action'],
        additionalProperties: false,
      },
    },
    {
      name: 'workbench_url',
      description: '返回本机「三尺讲台」Web App 地址，用于在 WorkBuddy 中通过 iframe / MCP Apps 内嵌完整图形界面。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    },
  ];

  async function callTool(name, args = {}) {
    if (name === LESSON_TOOL_NAME) {
      const result = await runLessonAction(rt.service, String(args?.action ?? ''), args?.payload ?? {}, {
        allowSecurityWrite: false,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(result) }],
        isError: result?.ok === false,
      };
    }
    if (name === 'workbench_url') {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ ok: true, data: { url: webAppUrl, dataRoot: rt.dataRoot } }),
        }],
        isError: false,
      };
    }
    return { content: [{ type: 'text', text: JSON.stringify({ ok: false, code: 'unknown-tool', message: name }) }], isError: true };
  }

  async function handle(message) {
    if (!message || typeof message !== 'object' || !message.method) return null;
    const id = message.id;
    const notify = id === undefined || id === null;
    const reply = (result) => (notify ? null : { jsonrpc: '2.0', id, result });
    const error = (code, msg) => (notify ? null : { jsonrpc: '2.0', id, error: { code, message: msg } });

    switch (message.method) {
      case 'initialize':
        return reply({
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: pkg.name, version: pkg.version },
        });
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools });
      case 'tools/call': {
        const name = String(message.params?.name ?? '');
        if (!tools.some((tool) => tool.name === name)) return error(-32602, `unknown tool: ${name}`);
        return reply(await callTool(name, message.params?.arguments ?? {}));
      }
      default:
        return error(-32601, `method not found: ${message.method}`);
    }
  }

  return { handle, tools, runtime: rt };
}

async function startStdio() {
  const port = Number(process.env.THREE_PODIUM_PORT || process.env.PORT || 17890);
  const webAppUrl = process.env.THREE_PODIUM_WEB_URL || `http://127.0.0.1:${port}/`;
  const rt = createRuntime();
  rt.saveDialog = exportDirSaveDialog(rt.dataRoot);
  const handler = createMcpHandler({ runtime: rt, webAppUrl });

  // Keep the Web App available whenever the connector is active; EADDRINUSE simply means
  // the extension service already owns the port, so stdio MCP still starts cleanly.
  let webServer = null;
  if (process.env.THREE_PODIUM_NO_WEB !== '1') {
    try {
      const { createServer } = await import('./serve.js');
      const { server } = createServer({ runtime: rt, port });
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
      });
      webServer = server;
      process.stderr.write(`[three-podium] Web App: ${webAppUrl}\n`);
    } catch (error) {
      process.stderr.write(`[three-podium] Web App 启动跳过: ${error?.message ?? error}\n`);
    }
  }

  let buffer = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      let response = null;
      try {
        response = await handler.handle(JSON.parse(line));
      } catch (err) {
        response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: String(err?.message ?? err) } };
      }
      if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
    }
  }
  // When the host closes stdio, release the loopback Web App so no orphan process lingers.
  if (webServer) {
    webServer.close();
    webServer.closeAllConnections?.();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await startStdio();
