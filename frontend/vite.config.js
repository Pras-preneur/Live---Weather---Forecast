import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';

/** Writes /sw.js with the list of built files, so every page works offline after one visit. Videos are left out. */
const offline = () => ({
  name: 'offline-sw',
  apply: 'build',
  generateBundle(_options, bundle) {
    const files = ['/index.html', '/favicon.svg', ...Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f)).map((f) => `/${f}`)];
    const version = createHash('sha256').update(files.join()).digest('hex').slice(0, 10);
    const source = readFileSync(new URL('./src/sw/sw-template.js', import.meta.url), 'utf8')
      .replace("'__VERSION__'", JSON.stringify(version))
      .replace('= __PRECACHE__', `= ${JSON.stringify(files)}`);
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_DEV_API_TARGET || 'http://localhost:5000';
  return {
    plugins: [offline()],
    server: { port: 5173, proxy: { '/api': { target, changeOrigin: true } } },
    preview: { port: 4173, proxy: { '/api': { target, changeOrigin: true } } },
    build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 700, rollupOptions: { output: { manualChunks: { three: ['three'] } } } },
  };
});
