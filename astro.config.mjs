// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

/**
 * Workaround for Astro 7.5.x Content Layer dev SSR cache bug on Windows:
 * `astroContentVirtualModPlugin` invalidates `.astro/data-store.json` and
 * `.astro/content-assets.mjs` when new `.mdx` entries are added during `astro dev`,
 * but omits `.astro/content-modules.mjs` (`\0astro:content-module-imports`) from
 * `RunnableDevEnvironment.runner.evaluatedModules` invalidation (and Windows
 * atomic file renames can bypass Chokidar). Without this, newly created `.mdx`
 * articles throw `UnknownContentCollectionError` until `astro dev` is restarted.
 *
 * @returns {any}
 */
function astroContentModulesHmrFix() {
  const modulesFile = path.resolve(rootDir, '.astro', 'content-modules.mjs');
  const dataStoreFile = path.resolve(rootDir, '.astro', 'data-store.json');
  const normModules = modulesFile.replace(/\\/g, '/');
  const virtualId = '\0astro:content-module-imports';
  let lastStamp = '';

  const readStamp = () => {
    try {
      const st = fs.statSync(modulesFile);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return '';
    }
  };

  /** @param {any} server */
  const invalidateContentModules = (server) => {
    const ts = Date.now();
    for (const env of Object.values(server.environments ?? {})) {
      const e = /** @type {any} */ (env);
      for (const file of [modulesFile, normModules]) {
        for (const mod of e.moduleGraph?.getModulesByFile?.(file) ?? []) {
          e.moduleGraph.invalidateModule(mod, undefined, ts, true);
        }
        for (const rmod of e.runner?.evaluatedModules?.getModulesByFile?.(file) ?? []) {
          e.runner.evaluatedModules.invalidateModule(rmod);
        }
      }
      const vmod = e.moduleGraph?.getModuleById?.(virtualId);
      if (vmod) e.moduleGraph.invalidateModule(vmod, undefined, ts, true);
      const rvmod = e.runner?.evaluatedModules?.getModuleById?.(virtualId);
      if (rvmod) e.runner.evaluatedModules.invalidateModule(rvmod);
    }
  };

  return {
    name: 'fix-astro-content-modules-hmr',
    /** @param {any} server */
    configureServer(server) {
      lastStamp = readStamp();
      server.watcher.add([modulesFile, dataStoreFile]);

      /** @param {string} changed */
      const onTouch = (changed) => {
        const norm = changed.replace(/\\/g, '/');
        if (
          norm === normModules ||
          norm.endsWith('/.astro/content-modules.mjs') ||
          norm.endsWith('/.astro/data-store.json') ||
          (norm.includes('/src/content/') && /\.mdx?$/i.test(norm))
        ) {
          lastStamp = readStamp();
          invalidateContentModules(server);
        }
      };

      server.watcher.on('add', onTouch);
      server.watcher.on('change', onTouch);
      server.watcher.on('unlink', onTouch);

      // Deterministic guard before SSR route rendering in case Windows Chokidar
      // misses an atomic rename on `.astro/content-modules.mjs` (Astro #17335).
      server.middlewares.use((/** @type {any} */ _req, /** @type {any} */ _res, /** @type {any} */ next) => {
        const current = readStamp();
        if (current && current !== lastStamp) {
          lastStamp = current;
          invalidateContentModules(server);
        }
        next();
      });
    },
  };
}

// https://astro.build/config
export default defineConfig({
  // User site: https://af8a2a.github.io/ is served from the domain root, so no `base`.
  site: 'https://af8a2a.github.io',
  integrations: [react(), mdx(), sitemap()],
  markdown: {
    shikiConfig: { theme: 'github-dark-dimmed' },
  },
  vite: {
    plugins: [tailwindcss(), astroContentModulesHmrFix()],
  },
});
