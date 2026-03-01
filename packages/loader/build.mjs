// esbuild config for Loader SDK.
// Target: single IIFE file, minified, < 10KB gzipped.
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

await build({
    entryPoints: ['src/index.ts'],
    bundle: true,              // Inline all imports including @sehmat/bridge
    format: 'iife',            // Runs immediately on script load
    minify: true,
    target: 'es2020',          // 96%+ browser coverage
    outfile: 'dist/sehmat-loader.js',
    sourcemap: true,           // Separate .map file, doesn't add to bundle
});

// BUILD SIZE GATE — fail if > 10KB gzipped
const raw = readFileSync('dist/sehmat-loader.js');
const gz = gzipSync(raw);
const sizeKB = (gz.length / 1024).toFixed(2);
console.log(`✅ sehmat-loader.js: ${(raw.length / 1024).toFixed(2)} KB raw, ${sizeKB} KB gzipped`);
if (gz.length > 10240) { console.error(`❌ FAILED: Exceeds 10KB gzip limit (${sizeKB} KB)`); process.exit(1); }
