// Mármol de la columna. La luz tiene dos partes:
//  · el sol y el contraluz se calculan aquí, con sombras que se ablandan según la distancia;
//  · los rebotes, el relleno y el cielo vienen horneados en Cycles para cada ángulo de giro.
// El color final pasa por la misma curva AgX que usa el archivo de Blender.

export const MAPAS_LUZ = 16;                       // múltiplo de 4: van juntos en los canales RGBA
const GRUPOS = MAPAS_LUZ / 4;

export const vertice = /* glsl */ `
out vec2 vUv;
out vec3 vN;
out vec3 vP;
void main() {
  vUv = uv;
  vec4 p = modelMatrix * vec4(position, 1.0);
  vP = p.xyz;
  vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

export const fragmento = /* glsl */ `
precision highp float;
precision highp sampler3D;
in vec2 vUv;
in vec3 vN;
in vec3 vP;
out vec4 salida;

uniform sampler2D tMarmol;
uniform sampler2D tHueco;
uniform sampler2D tLuzFija;
uniform sampler2D tLuz[${GRUPOS}];
uniform vec3 uCurva[${MAPAS_LUZ}];
uniform float uTope;

// dos mapas de sombras en una textura: [0] el sol, [1] el contraluz
uniform sampler2D tSombra;
uniform mat4 uSolar[2];       // mundo -> mapa (xy en 0..1, z en metros)
uniform vec2 uMetros;         // tamaño de cada mapa en metros
uniform float uAlcance;       // profundidad de cada mapa en metros
uniform vec2 uRadio;          // tangente del radio aparente de cada luz

uniform vec3 uSolHacia;
uniform vec3 uSolLuz;
uniform vec3 uContraHacia;
uniform vec3 uContraLuz;
uniform vec3 uRellenoHacia;
uniform vec3 uRellenoLuz;
uniform vec3 uCielo;

uniform sampler3D tAgx;

const float PI = 3.14159265;

float ruido(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

vec2 espiral(int i, float n, float giro) {
  float r = sqrt((float(i) + 0.5) / n);
  float a = float(i) * 2.39996323 + giro;
  return r * vec2(cos(a), sin(a));
}

// Sombra de borde variable: nítida junto al objeto que la da, más blanda cuanto más lejos.
// Devuelve 1 = iluminado, 0 = en sombra. cual = 0: sol; 1: contraluz.
vec3 iluminado(int cual, vec3 p, vec3 n, float nl) {
  vec3 q = (uSolar[cual] * vec4(p + n * (0.004 + 0.010 * (1.0 - nl)), 1.0)).xyz;
  vec2 escala = vec2(0.5, 1.0) / uMetros;                 // cada mapa ocupa media textura
  vec2 c = vec2((clamp(q.x, 0.02, 0.98) + float(cual)) * 0.5, q.y);
  float tang = cual == 0 ? uRadio.x : uRadio.y;
  float busca = 0.9 * tang, z = q.z - 0.004;
  float azar = ruido(gl_FragCoord.xy) * 6.2831853;
  float suma = 0.0, n0 = 0.0;
  for (int i = 0; i < BUSCA; i++) {
    float h = textureLod(tSombra, c + espiral(i, float(BUSCA), azar * 0.35) * busca * escala, 0.0).r * uAlcance;
    if (h < z) { suma += h; n0 += 1.0; }
  }
  if (n0 < 0.5) return vec3(1.0);
  // El mármol es algo translúcido: nunca deja un borde del todo nítido, y como el rojo
  // penetra más que el azul, ese borde queda un poco cálido.
  float radio = clamp((z - suma / n0) * tang, 0.014, busca);
  float giro = azar * smoothstep(0.012, 0.05, radio);     // solo hace falta en sombras muy blandas
  vec3 luz = vec3(0.0), total = vec3(0.0);
  for (int i = 0; i < FILTRA; i++) {
    vec2 e = espiral(i, float(FILTRA), giro), d = e * radio;
    vec3 peso = 1.0 - smoothstep(vec3(0.80, 0.73, 0.66), vec3(1.05, 0.99, 0.93), vec3(length(e)));
    luz += peso * step(z - length(d) * 0.9, textureLod(tSombra, c + d * escala, 0.0).r * uAlcance);
    total += peso;
  }
  return luz / total;
}

// brillo GGX de una luz direccional
float brillo(vec3 n, vec3 v, vec3 l, float a, float f0) {
  float nl = max(dot(n, l), 0.0);
  if (nl <= 0.0) return 0.0;
  vec3 h = normalize(v + l);
  float nv = max(dot(n, v), 1e-3), nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
  float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * d * d);
  float V = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  float F = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  return D * V * F * nl;
}

// reflejo medio de un dieléctrico (ajuste de Karis)
float dielectrico(float f0, float rug, float nv) {
  vec4 r = rug * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}

vec3 cielo(float y) {
  vec3 bajo = vec3(0.30, 0.29, 0.27), medio = vec3(0.80, 0.79, 0.77), alto = vec3(1.15);
  return uCielo * mix(mix(bajo, medio, smoothstep(-0.65, 0.15, y)), alto, smoothstep(-0.10, 0.85, y));
}

vec3 agx(vec3 c) {
  const float E = 0.002, M = 32.0, N = 33.0;
  vec3 t = (log2(max(c, 0.0) + E) - log2(E)) / (log2(M + E) - log2(E));
  return texture(tAgx, (clamp(t, 0.0, 1.0) * (N - 1.0) + 0.5) / N).rgb;
}

void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(cameraPosition - vP);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  vec3 marmol = texture(tMarmol, vUv).rgb;
  float hueco = texture(tHueco, vUv).r;

  // luz horneada: una parte fija más lo que cambia con el giro
  vec3 p = texture(tLuzFija, vUv).rgb;
  vec3 horneada = p * p * uTope;
  vec4 r4;
  ${Array.from({ length: GRUPOS }, (_, g) => `r4 = texture(tLuz[${g}], vUv) * 2.0 - 1.0;
  horneada += r4.x * uCurva[${g * 4}] + r4.y * uCurva[${g * 4 + 1}] + r4.z * uCurva[${g * 4 + 2}] + r4.w * uCurva[${g * 4 + 3}];`).join('\n  ')}
  horneada = max(horneada, 0.0);

  // sol y contraluz directos
  float nl = dot(n, uSolHacia), nc = dot(n, uContraHacia);
  vec3 s = nl > 0.0 ? iluminado(0, vP, n, nl) : vec3(0.0);
  vec3 k = nc > 0.0 ? iluminado(1, vP, n, nc) : vec3(0.0);
  vec3 luz = horneada + uSolLuz / PI * max(nl, 0.0) * s + uContraLuz / PI * max(nc, 0.0) * k;

  const float F0 = 0.04;
  float rug = 0.50, a = rug * rug;
  float refl = dielectrico(F0, rug, nv);
  vec3 color = marmol * luz * (1.0 - refl) / (1.0 - dielectrico(F0, rug, 1.0));

  // brillos
  float tapa = hueco * hueco;
  color += uSolLuz * brillo(n, v, uSolHacia, a, F0) * s;
  color += uContraLuz * brillo(n, v, uContraHacia, a + 0.05, F0) * k;
  color += uRellenoLuz * brillo(n, v, uRellenoHacia, a + 0.12, F0) * tapa;
  vec3 r = reflect(-v, n);
  color += cielo(r.y * (1.0 - a)) * refl * clamp(pow(nv + hueco, exp2(-16.0 * a - 1.0)) - 1.0 + hueco, 0.0, 1.0);

  vec3 c = agx(color) + (ruido(gl_FragCoord.yx) - 0.5) / 255.0;
  salida = vec4(c, 1.0);
}`;

// Junta cuatro mapas grises en los canales de una sola textura.
export const verticeJunta = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const fragmentoJunta = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 salida;
uniform sampler2D t[4];
void main() { salida = vec4(texture(t[0], vUv).r, texture(t[1], vUv).r, texture(t[2], vUv).r, texture(t[3], vUv).r); }`;

export const verticeSombra = /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const fragmentoSombra = /* glsl */ `
precision lowp float;
out vec4 nada;
void main() { nada = vec4(1.0); }`;
