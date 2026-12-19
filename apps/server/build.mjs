// Собирает сервер в один файл dist/index.js. Пакеты из node_modules не встраиваются,
// а общий код из packages/core встраивается.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
  alias: { '@ts/core': '../../packages/core/src/index.ts' },
});
console.log('server built');
