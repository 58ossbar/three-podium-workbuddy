/** Bundle React + ReactDOM locally so the Web App needs no CDN or network access. */
import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await esbuild.build({
  stdin: {
    contents: [
      "import * as React from 'react';",
      "import * as ReactDOMClient from 'react-dom/client';",
      'window.React = React;',
      'window.ReactDOM = { createRoot: ReactDOMClient.createRoot, hydrateRoot: ReactDOMClient.hydrateRoot };',
    ].join('\n'),
    resolveDir: root,
    loader: 'js',
  },
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120'],
  minify: true,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: path.join(root, 'src', 'vendor', 'react.js'),
});

console.log('src/vendor/react.js 已生成（React + ReactDOM 本地打包，无外网依赖）');
