// @ts-check
import { defineConfig } from 'astro/config';

// Dirección definitiva de la web, por ejemplo 'https://midominio.com'. Con ella se activan
// la imagen al compartir, la dirección oficial de cada página y el mapa del sitio.
const direccion = 'https://robertosgdz.github.io';

export default defineConfig({
  site: direccion || undefined,
  devToolbar: { enabled: false },
  vite: { assetsInclude: ['**/*.glb', '**/*.bin'], build: { chunkSizeWarningLimit: 900 } },
});
