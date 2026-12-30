/**
 * 三尺讲台 · WorkBuddy 扩展后台服务
 * WorkBuddy 宿主 fork 本进程并守护它；导出 activate()，返回清理函数。
 * 与 MCP 连接器共用 ../bin/serve.js 与同一份本地数据目录。
 */
'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

const PORT = Number(process.env.THREE_PODIUM_PORT || process.env.PORT || 17890);
const HOST = process.env.THREE_PODIUM_HOST || '127.0.0.1';

async function activate() {
  const servePath = path.resolve(__dirname, '..', 'bin', 'serve.js');
  const { createServer } = await import(pathToFileURL(servePath).href);
  const { server, runtime } = createServer({ port: PORT });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, resolve);
  });
  console.log(`[three-podium] 扩展后台服务已启动: http://${HOST}:${PORT}/`);
  console.log(`[three-podium] 数据目录: ${runtime.dataRoot}`);

  return () => {
    console.log('[three-podium] 扩展后台服务正在停止…');
    server.close();
    setTimeout(() => process.exit(0), 3000).unref();
  };
}

module.exports = { activate };

if (require.main === module) {
  activate().catch((error) => {
    console.error(`[three-podium] 启动失败: ${error?.message || error}`);
    process.exit(1);
  });
}
