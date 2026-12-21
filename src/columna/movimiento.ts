// La columna gira despacio sobre su eje y, además, se vuelve un poco hacia el cursor.
import type { crearEscena } from './escena';

const GIRO_INICIAL = -28;        // el de la imagen fija
const VELOCIDAD = 8;             // grados por segundo: una vuelta cada 45 s
const HACIA_CURSOR = { giro: 11, cabeceo: 2.6, ladeo: 1.1 };   // grados, con el cursor en el borde
const SUAVIDAD = 2.6;            // mayor = responde antes

export function mover(lienzo: HTMLCanvasElement, escena: Awaited<ReturnType<typeof crearEscena>>) {
  let destinoX = 0, destinoY = 0, x = 0, y = 0;
  let vuelta = GIRO_INICIAL, marcha = 0;
  let antes = 0, cuadro = 0, visible = true;
  let cuenta = 0, suma = 0, media = Infinity, vigilar = true;

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = lienzo.getBoundingClientRect();
    destinoX = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth / 2)));
    destinoY = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (innerHeight / 2)));
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { destinoX = destinoY = 0; });

  // Si el equipo no llega a 48 fps, baja la resolución; si bajarla no ayuda, la repone.
  function medirRitmo(dt: number) {
    if (!vigilar || dt > 0.2) return;
    suma += dt;
    if (++cuenta < 45) return;
    const ahora = suma / cuenta;
    cuenta = suma = 0;
    if (ahora < 0.021) return;
    if (ahora > media * 0.93) { escena.escalar(1 / 0.82); vigilar = false; return; }
    media = ahora;
    vigilar = escena.escalar(0.82);
  }

  function paso(t: number) {
    cuadro = visible ? requestAnimationFrame(paso) : 0;
    const real = antes ? (t - antes) / 1000 : 0;
    const dt = Math.min(real, 0.05);
    antes = t;
    marcha += (1 - marcha) * (1 - Math.exp(-dt * 1.2));          // arranca sin tirón
    vuelta += VELOCIDAD * marcha * dt;
    const k = 1 - Math.exp(-dt * SUAVIDAD);
    x += (destinoX - x) * k;
    y += (destinoY - y) * k;
    escena.pintar(vuelta + x * HACIA_CURSOR.giro, y * HACIA_CURSOR.cabeceo, -x * HACIA_CURSOR.ladeo);
    medirRitmo(real);
  }

  new ResizeObserver(() => escena.medir()).observe(lienzo);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !cuadro) { antes = 0; cuadro = requestAnimationFrame(paso); }
  }).observe(lienzo);

  escena.pintar(GIRO_INICIAL);
}
