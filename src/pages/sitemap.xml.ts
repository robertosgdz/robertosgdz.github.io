import type { APIRoute } from 'astro';

// Mapa del sitio para buscadores: la portada y cada página de esta carpeta.
const paginas = Object.keys(import.meta.glob('./*.astro'))
  .map((f) => f.slice(2, -6))
  .filter((p) => p !== '404')
  .map((p) => (p === 'index' ? '/' : `/${p}/`));

export const GET: APIRoute = ({ site }) => new Response(
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    site ? paginas.map((p) => `  <url><loc>${new URL(p, site)}</loc></url>\n`).join('') : ''
  }</urlset>\n`,
  { headers: { 'Content-Type': 'application/xml' } },
);
