"""Prepara el render de la columna rota para la página 404.

Recorta los márgenes vacíos de renders/jonica_rota.png (en la raíz del proyecto; sale de
scripts/ir_run.py) y lo deja en src/assets/columna/rota.png. De los tamaños y del formato se
encarga Astro al compilar.

Uso: python rota.py [RENDER.png]      (necesita numpy y pillow)
"""
import os
import sys

import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
RENDER = os.path.join(AQUI, '..', '..', 'renders', 'jonica_rota.png')
SALIDA = os.path.join(AQUI, '..', 'src', 'assets', 'columna', 'rota.png')
UMBRAL = 2      # de 255: por debajo, la sombra no se distingue del fondo
AIRE = 4        # píxeles que se dejan alrededor del contenido

datos = np.array(Image.open(sys.argv[1] if len(sys.argv) > 1 else RENDER).convert('RGBA'))
datos[datos[..., 3] <= UMBRAL] = 0
filas = np.flatnonzero(datos[..., 3].any(axis=1))
columnas = np.flatnonzero(datos[..., 3].any(axis=0))
arriba, abajo = max(filas[0] - AIRE, 0), min(filas[-1] + 1 + AIRE, datos.shape[0])
izquierda, derecha = max(columnas[0] - AIRE, 0), min(columnas[-1] + 1 + AIRE, datos.shape[1])
recorte = Image.fromarray(datos[arriba:abajo, izquierda:derecha])
recorte.save(SALIDA, optimize=True)
print('de x %d..%d, y %d..%d -> %d x %d, %d KB' % (izquierda, derecha, arriba, abajo, *recorte.size, os.path.getsize(SALIDA) // 1024))
