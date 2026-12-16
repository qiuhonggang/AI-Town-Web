import { isAbsolute, resolve } from 'node:path';
import { defineConfig, loadEnv, normalizePath } from 'vite';
import { createModelPlugin } from './server/model.mjs';

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'AI_TOWN_'), ...process.env };
  const configuredPath = env.AI_TOWN_MODEL_SETTINGS_PATH;
  const settings = normalizePath(configuredPath && isAbsolute(configuredPath)
    ? configuredPath : resolve('.model-settings.json'));
  return {
    plugins: [createModelPlugin(env)],
    optimizeDeps: { entries: ['index.html'] },
    server: {
      watch: { ignored: ['**/artifacts/**', '**/.model-cache/**', settings, settings + '.*.tmp'] },
      fs: {
        deny: [
          '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
          '.model-settings.json', '.model-settings.json.*.tmp', '**/.model-cache/**', settings, settings + '.*.tmp',
        ],
      },
    },
    build: {
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
        },
      },
    },
  };
});
