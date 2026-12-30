/** Sync the single-source-of-truth core from the DSH edition into this self-contained bundle. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = path.resolve(root, '..', 'dsh-edu-three-podium');

const required = [
  path.join(core, 'lib', 'service.js'),
  path.join(core, 'lib', 'actions.js'),
  path.join(core, 'dist', 'client.js'),
  path.join(core, 'icon.svg'),
];
for (const file of required) {
  try {
    await fs.access(file);
  } catch {
    throw new Error(`缺少内核源文件：${file}，请先构建 DSH 版（npm run build）`);
  }
}

async function replaceDir(from, to) {
  await fs.rm(to, { recursive: true, force: true });
  await fs.cp(from, to, { recursive: true });
}

await replaceDir(path.join(core, 'lib'), path.join(root, 'lib'));
await replaceDir(path.join(core, 'packs'), path.join(root, 'packs'));
await replaceDir(path.join(core, 'src'), path.join(root, 'src', 'core'));
await replaceDir(path.join(core, 'locale'), path.join(root, 'locale'));
await fs.mkdir(path.join(root, 'dist'), { recursive: true });
await fs.copyFile(path.join(core, 'dist', 'client.js'), path.join(root, 'dist', 'client.js'));
await fs.copyFile(path.join(core, 'icon.svg'), path.join(root, 'icon.svg'));
await fs.copyFile(path.join(core, 'icon.svg'), path.join(root, 'connector', 'icon.svg'));

const files = await fs.readdir(path.join(root, 'lib'));
console.log(`内核已同步：${files.length} 个 lib 模块 + packs / locale / dist/client.js / icon.svg`);
