import { build } from 'esbuild';
await build({
    entryPoints: ['src/index.ts'],
    bundle: true, format: 'esm', outfile: 'dist/index.js',
    minify: true, target: 'es2020', sourcemap: true,
});
console.log('✅ @sehmat/exp-sdk built');
