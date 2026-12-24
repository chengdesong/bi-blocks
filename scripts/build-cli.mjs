import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const entry = path.join(rootDir, 'cli', 'index.ts');
const outFile = path.join(rootDir, 'dist-cli', 'bi-blocks.mjs');

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await esbuild.build({
  entryPoints: [entry],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  logLevel: 'info',
  banner: {
    js: [
      '#!/usr/bin/env node',
      'import { createRequire as __biCreateRequire } from "node:module";',
      'const require = __biCreateRequire(import.meta.url);',
    ].join('\n'),
  },
});

fs.chmodSync(outFile, 0o755);
console.log(`Built executable CLI: ${outFile}`);
