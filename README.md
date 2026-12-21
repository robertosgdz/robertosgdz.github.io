# Portafolio de RobertoSgD

Portada en Astro con la columna jónica en three.js, sección «Sobre mí», página de proyectos, página de contacto
y página de error 404 con la columna rota.

```
pnpm install
pnpm dev        # http://localhost:4321
pnpm build      # deja la web en dist/
pnpm preview    # sirve dist/ para comprobarla
```

| Qué cambiar | Dónde |
| --- | --- |
| Nombre, títulos y frase | `src/pages/index.astro` |
| Enlaces de la cabecera | `menu` en `src/layouts/Pagina.astro` |
| Proyectos: textos, tecnologías, enlaces y capturas | `src/pages/proyectos.astro` y `src/assets/proyectos/` |
| Textos de «Sobre mí»: experiencia, formación y conocimientos | `src/components/SobreMi.astro` |
| Currículum | `public/Roberto-Segado-Diaz-CV.pdf` y su miniatura, `src/assets/cv.png` |
| Correo, teléfono y disponibilidad | `src/datos.ts` |
| Página de error 404: título, texto y llaves | `src/pages/404.astro` |
| Imagen de la página 404 | `src/assets/columna/rota.png`, hecha con `blender/rota.py` |
| Dirección definitiva de la web (buscadores e imagen al compartir) | `direccion` en `astro.config.mjs` |
| Imagen al compartir | `public/compartir.jpg`, hecha con `compartir/imagen.html` |
| Pie de página | `src/layouts/Pagina.astro` |
| Tamaño y posición de las llaves | `.llave` en `src/components/Columna.astro` |
| Colores, tamaños y márgenes | `src/styles/global.css` |
| Velocidad de giro y respuesta al ratón | constantes al principio de `src/columna/movimiento.ts` |

## Publicar

La web está en https://robertosgdz.github.io. Cada `git push` a `main` la compila y la publica
(`.github/workflows/publicar.yml`); tarda alrededor de un minuto.

## Cómo se consigue el aspecto de Cycles

El sol y el contraluz se calculan en el navegador, con sombras de borde variable. Los rebotes de luz,
el relleno, el cielo y el color del mármol están horneados en Cycles para 40 ángulos de giro, y
`src/columna/sombreador.ts` los mezcla según el ángulo. El color final pasa por la misma curva AgX
que usa el archivo de Blender. La columna se descarga cuando la página ya está completa.
Sin WebGL, con «reducir movimiento», con ahorro de datos o con una conexión lenta, se ve un render fijo.

## Rehacer la columna

Solo hace falta si cambian la forma, el mármol o las luces (constantes al principio de `blender/columna.py`).

```
blender --background --factory-startup --python blender/columna.py -- construir
blender --background --factory-startup --python blender/columna.py -- malla
blender --background --factory-startup --python blender/columna.py -- color
blender --background --factory-startup --python blender/columna.py -- luz
blender --background --factory-startup --python blender/columna.py -- imagen
node blender/malla.mjs
python blender/comprimir.py
```

Después, copia de `blender/trabajo/` a `src/assets/columna/`: `agx.bin`, `escena.json` y
`cycles_-28.png` (con el nombre `fija.png`).

## Página 404

`src/pages/404.astro` repite la portada del inicio con la columna caída encima del título. En pantallas
altas (móvil y tableta en vertical) aparecen, donde estaba la columna, las llaves del inicio vacías.
Astro la deja en `dist/404.html`, el archivo que los alojamientos estáticos habituales sirven solos
cuando una dirección no existe. En la cabecera no sale «Inicio»: el enlace va en el texto.

La imagen es un recorte de `..\renders\jonica_rota.png`, el render de `..\ionic_column_rota.blend`
(ver `..\JONICA_ROTA.md`). Si se rehace el render:

```
python blender/rota.py
```
