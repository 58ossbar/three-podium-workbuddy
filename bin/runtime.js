/** Shared service bootstrap for the MCP connector and the local Web App. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store, defaultDataRoot } from '../lib/store.js';
import { LessonService } from '../lib/service.js';

const bundleDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Read model settings from WorkBuddy / generic env; never exposed to callers. */
export function modelConfigFromEnv(env = process.env) {
  const baseUrl = String(env.WORKBUDDY_MODEL_BASE_URL || env.THREE_PODIUM_MODEL_BASE_URL || '').trim();
  const apiKey = String(env.WORKBUDDY_MODEL_API_KEY || env.THREE_PODIUM_MODEL_API_KEY || '').trim();
  const model = String(env.WORKBUDDY_MODEL_NAME || env.THREE_PODIUM_MODEL_NAME || '').trim();
  if (!baseUrl && !apiKey && !model) return null;
  return { baseUrl, apiKey, model, temperature: Number(env.WORKBUDDY_MODEL_TEMPERATURE ?? 0.2) };
}

/** Safe local Save As replacement: writes into <dataRoot>/exports with no overwrite. */
export function exportDirSaveDialog(dataRoot) {
  return async ({ fileName } = {}) => {
    const dir = path.join(dataRoot, 'exports');
    await fs.mkdir(dir, { recursive: true });
    const safe = path.basename(String(fileName || 'export'));
    let target = path.join(dir, safe);
    const ext = path.extname(target);
    const stem = target.slice(0, -ext.length || undefined);
    for (let index = 2; await fs.stat(target).then(() => true).catch(() => false); index += 1) {
      target = `${stem} (${index})${ext}`;
    }
    return target;
  };
}

export function createRuntime({ dataRoot, modelConfig = null, saveDialog = null } = {}) {
  const root = path.resolve(dataRoot || process.env.THREE_PODIUM_DATA_ROOT || defaultDataRoot());
  const store = new Store({ dataRoot: root });
  const service = new LessonService({
    store,
    bundleDir,
    dataRoot: root,
    modelConfig: modelConfig === null ? modelConfigFromEnv() : modelConfig,
    saveDialog,
  });
  return { dataRoot: root, store, service, bundleDir };
}
