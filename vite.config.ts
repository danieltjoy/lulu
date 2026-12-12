import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function excludeDevFirebaseConfigInBuild(): Plugin {
  const devFirebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const virtualId = '\0virtual:excluded-dev-firebase-config';
  return {
    name: 'exclude-dev-firebase-config-in-build',
    apply: 'build',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === '../firebase-applet-config.json' || source === './firebase-applet-config.json') {
        return virtualId;
      }
      if (importer && source.endsWith('firebase-applet-config.json')) {
        const resolved = path.resolve(path.dirname(importer), source);
        if (resolved === devFirebaseConfigPath) {
          return virtualId;
        }
      }
      return null;
    },
    load(id) {
      if (id === virtualId) {
        return 'export default undefined;';
      }
      return null;
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [excludeDevFirebaseConfigInBuild(), react(), tailwindcss()],
    define: {},
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
