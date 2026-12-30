/** Install / update this plugin in the local WorkBuddy desktop marketplace + extension dir. */
import fs from 'node:fs/promises';
import { promises as fsPromises } from 'node:fs';
import path from 'node:path';

const writeFile = fsPromises.writeFile;
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wbHome = path.join(os.homedir(), '.workbuddy');
const pluginsHome = path.join(wbHome, 'plugins');
const marketRoot = path.join(pluginsHome, 'marketplaces', 'workbuddy-plugins-local');
const cacheRoot = path.join(pluginsHome, 'cache', 'workbuddy-plugins-local', 'three-podium-workbuddy', '1.0.0');
const extRoot = path.join(wbHome, 'extensions-dev', 'three-podium-workbuddy');
const NAME = 'three-podium-workbuddy';
const VERSION = '1.0.0';

/** Overwrite files in place: WorkBuddy may hold the installed directory open (EBUSY on rm). */
async function syncProject(dest, withExtensionMeta = false) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'test') continue;
    await fs.cp(path.join(root, entry.name), path.join(dest, entry.name), { recursive: true, force: true });
  }
  if (withExtensionMeta) {
    for (const file of ['extension.json', 'distribution.json', 'distribution.request.json', 'package-metadata.json']) {
      await fs.cp(path.join(root, 'extension', file), path.join(dest, file), { force: true });
    }
    for (const dir of ['assets', 'ui', 'server']) {
      await fs.cp(path.join(root, 'extension', dir), path.join(dest, dir), { recursive: true, force: true });
    }
  }
}

await fs.mkdir(marketRoot, { recursive: true });
await syncProject(path.join(marketRoot, NAME));
await syncProject(cacheRoot);
await syncProject(extRoot, true);

const manifestPath = path.join(marketRoot, '.codebuddy-plugin', 'marketplace.json');
await fs.mkdir(path.dirname(manifestPath), { recursive: true });
let manifest = { name: 'workbuddy-plugins-local', description: 'workbuddy-plugins-local marketplace (auto-generated)', plugins: [] };
try {
  manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
} catch { /* create fresh */ }
manifest.plugins = Array.isArray(manifest.plugins) ? manifest.plugins : [];
const entry = {
  name: NAME,
  source: `./${NAME}`,
  description: '三尺讲台 WorkBuddy 版：完整复用 DSH 版内核与界面，含课程骨架、活教材、思维导图、成绩分析与学校报告。',
  version: VERSION,
};
const idx = manifest.plugins.findIndex((item) => item.name === NAME);
if (idx === -1) manifest.plugins.push(entry);
else manifest.plugins[idx] = entry;
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

const registryPath = path.join(pluginsHome, 'installed_plugins.json');
let registry = { version: 2, plugins: {} };
try {
  registry = JSON.parse(await fs.readFile(registryPath, 'utf8'));
} catch { /* create fresh */ }
registry.plugins = registry.plugins || {};
const now = new Date().toISOString();
const existing = registry.plugins[`${NAME}@workbuddy-plugins-local`]?.[0];
registry.plugins[`${NAME}@workbuddy-plugins-local`] = [{
  scope: 'user',
  installPath: cacheRoot.split(path.sep).join('/'),
  version: VERSION,
  installedAt: existing?.installedAt || now,
  lastUpdated: now,
}];
await writeFile(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');

if (!registry.plugins['sanchi-jiangtai@workbuddy-plugins-local']) {
  console.log('注：本机已无 sanchi-jiangtai 注册项（由 WorkBuddy 自行管理），本脚本未改动它。');
}

console.log(`已更新本机 WorkBuddy：${NAME}@workbuddy-plugins-local`);
console.log(`  插件市场：${path.join(marketRoot, NAME)}`);
console.log(`  运行缓存：${cacheRoot}`);
console.log(`  左侧扩展：${extRoot}`);
