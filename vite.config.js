import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  base: './', // relative asset paths so the bundle works inside the Android WebView
  define: {
    // Build number baked into the web bundle (CI run number; 0 for local builds).
    __BUILD__: JSON.stringify(Number(process.env.BUILD_NUMBER || 0)),
    // Version from package.json (see CHANGELOG.md).
    __VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
    // three.js in a chunk of their own: they change only on an upgrade, so
    // the browser keeps them cached while the game's own code changes from build to build.
    rolldownOptions: {
      output: { advancedChunks: { groups: [{ name: 'vendor', test: /node_modules[\\/](three)[\\/]/ }] } },
    },
  },
});
