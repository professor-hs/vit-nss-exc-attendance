import { build } from 'esbuild';

await build({
  entryPoints: ['server/vercel-fn.ts'],
  outfile: 'api/fn.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
});
