import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Replaces __BUILD_ID__ in public/sw.js with a hash of the build files: when the code changes, the cache name changes too */
function swBuildId(): Plugin {
  let outDir = 'dist';
  let id = '';
  return {
    name: 'sw-build-id',
    apply: 'build',
    configResolved: (c) => void (outDir = c.build.outDir),
    generateBundle: (_o, bundle) => {
      id = createHash('sha256').update(Object.keys(bundle).sort().join('|')).digest('hex').slice(0, 10);
    },
    closeBundle: () => {
      const file = path.resolve(outDir, 'sw.js');
      const src = readFileSync(file, 'utf8');
      if (!src.includes('__BUILD_ID__')) throw new Error('__BUILD_ID__ not found in sw.js');
      writeFileSync(file, src.replaceAll('__BUILD_ID__', id));
    },
  };
}

export default defineConfig(({ command, mode }) => {
  // Do not let a production build accidentally point at the localhost API
  if (command === 'build' && mode === 'production' && !loadEnv(mode, process.cwd()).VITE_API_URL) {
    throw new Error('VITE_API_URL is not set (put it in .env.production or in the hosting environment variables)');
  }
  return { plugins: [react(), tailwindcss(), swBuildId()] };
});