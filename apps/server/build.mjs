// Собирает сервер в dist/index.js и команду резервных копий в dist/backup.js. Пакеты из node_modules не встраиваются,
// а общий код из packages/core встраивается.
import { build } from 'esbuild';
const common = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
  alias: { '@ts/core': '../../packages/core/src/index.ts' },
};
// Сервер приложения и отдельная команда резервных копий (сервис «backup» в Railway).
await build({ ...common, entryPoints: ['src/index.ts'], outfile: 'dist/index.js' });
await build({ ...common, entryPoints: ['src/backup/cli.ts'], outfile: 'dist/backup.js' });
await build({ ...common, entryPoints: ['src/daily/cli.ts'], outfile: 'dist/daily-top.js' });
console.log('server built');
