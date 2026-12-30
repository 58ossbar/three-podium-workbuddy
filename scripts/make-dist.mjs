/** Build the offline distribution zip and the Connector submission zip (true PKZIP format). */
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseDir = path.join(root, 'dist-release');
const name = 'three-podium-workbuddy-1.0.0';
const stage = path.join(releaseDir, name);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() >> 1) & 0x1f);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, day };
}

async function collect(baseDir, prefix = '') {
  const entries = [];
  for (const entry of await fs.readdir(baseDir, { withFileTypes: true })) {
    const full = path.join(baseDir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      entries.push({ name: `${rel}/`, dir: true });
      entries.push(...await collect(full, rel));
    } else if (entry.isFile()) {
      entries.push({ name: rel, dir: false, full });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

/** Minimal standards-compliant PKZIP (deflate, UTF-8 names, no external tools). */
async function writeZip(sourceDir, outFile) {
  const items = await collect(sourceDir);
  const { time, day } = dosDateTime(new Date());
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const item of items) {
    const nameBuf = Buffer.from(item.name, 'utf8');
    const raw = item.dir ? Buffer.alloc(0) : await fs.readFile(item.full);
    const packed = item.dir ? raw : zlib.deflateRawSync(raw, { level: 6 });
    const crc = item.dir ? 0 : crc32(raw);
    const flags = 0x0800; // UTF-8 filename

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(item.dir ? 0 : 8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(item.dir ? 0 : 8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(item.dir ? 0x10 : 0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + packed.length;
  }

  const centralSize = centrals.reduce((sum, buf) => sum + buf.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(items.length, 8);
  eocd.writeUInt16LE(items.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  await fs.writeFile(outFile, Buffer.concat([...locals, ...centrals, eocd]));
}

await fs.rm(stage, { recursive: true, force: true });
await fs.mkdir(stage, { recursive: true });
for (const entry of await fs.readdir(root, { withFileTypes: true })) {
  if (entry.name === '.git' || entry.name === 'test' || entry.name === 'dist-release') continue;
  await fs.cp(path.join(root, entry.name), path.join(stage, entry.name), { recursive: true });
}

const offlineZip = path.join(releaseDir, `${name}.zip`);
await writeZip(stage, offlineZip);
const info = await fs.stat(offlineZip);
console.log(`离线分发包已生成：${offlineZip}`);
console.log(`大小：${(info.size / 1024 / 1024).toFixed(1)} MB（含运行时与依赖，目标机仅需 Node.js 18+）`);
console.log('其他用户解压后双击 install.cmd，再重启 WorkBuddy 即可。');

const connectorZip = path.join(releaseDir, 'three-podium-connector-1.0.0.zip');
await writeZip(path.join(root, 'connector'), connectorZip);
const cInfo = await fs.stat(connectorZip);
console.log(`Connector 提审包已生成：${connectorZip} (${(cInfo.size / 1024).toFixed(1)} KiB)`);
