import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'fs';
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist/assets', { recursive: true });
cpSync('public', 'dist', { recursive: true }); cpSync('index.html', 'dist/index.html');
await build({ entryPoints: { app: 'src/main.js' }, bundle: true, format: 'esm', platform: 'browser', target: ['safari15', 'chrome100', 'firefox100'],
  outdir: 'dist/assets', minify: true, sourcemap: true, legalComments: 'none', define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, logLevel: 'info' });
