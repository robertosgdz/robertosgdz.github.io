import {
  ClampToEdgeWrapping, Data3DTexture, DepthTexture, FrontSide, GLSL3, Group, LinearFilter, LinearMipmapLinearFilter,
  LinearSRGBColorSpace, Matrix4, Mesh, NearestFilter, NoBlending, NoColorSpace, NoToneMapping, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  RedFormat, RGBAFormat, Scene, ShaderMaterial, SRGBColorSpace, Texture, UnsignedIntType, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import modelo from '../assets/columna/columna.glb?url';
import tablaAgx from '../assets/columna/agx.bin?url';
import datos from '../assets/columna/escena.json';
import luz from '../assets/columna/luz.json';
import {
  fragmento, fragmentoJunta, fragmentoSombra, MAPAS_LUZ, vertice, verticeJunta, verticeSombra,
} from './sombreador';

const urls = import.meta.glob<string>('../assets/columna/*.webp', { eager: true, query: '?url', import: 'default' });
const RAD = Math.PI / 180;
const ALTURA = 7.45;

/** Descarga un archivo. El alojamiento falla a veces de forma puntual: lo pide hasta tres veces. */
async function pedir(url: string) {
  for (let intento = 1; ; intento++) {
    const r = await fetch(url).catch((e) => { if (intento === 3) throw e; });
    if (r?.ok) return r;
    if (intento === 3) throw new Error(`${r?.status} al descargar ${url}`);
    await new Promise((sigue) => setTimeout(sigue, 500 * intento));
  }
}

async function cargarMapa(nombre: string, lado: number, gris: boolean, aniso: number, color = !gris) {
  const r = await pedir(urls[`../assets/columna/${nombre}_${lado}.webp`]);
  const t = new Texture(await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  t.flipY = false;
  t.format = gris ? RedFormat : RGBAFormat;
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

async function cargarAgx() {
  const t = new Data3DTexture(new Uint8Array(await (await pedir(tablaAgx)).arrayBuffer()), 33, 33, 33);
  t.format = RGBAFormat;
  t.minFilter = t.magFilter = LinearFilter;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Pasa los mapas grises, de cuatro en cuatro, a los canales de una textura: menos lecturas por píxel. */
function juntar(renderer: WebGLRenderer, grises: Texture[], aniso: number) {
  const camara = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: verticeJunta, fragmentShader: fragmentoJunta,
    depthTest: false, depthWrite: false, blending: NoBlending, uniforms: { t: { value: [] } },
  });
  const plano = new Mesh(new PlaneGeometry(2, 2), material);
  const salida: Texture[] = [];
  for (let i = 0; i < grises.length; i += 4) {
    const cuatro = grises.slice(i, i + 4);
    const destino = new WebGLRenderTarget(1024, 1024, {
      depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: aniso,
    });
    material.uniforms.t.value = cuatro;
    renderer.setRenderTarget(destino);
    renderer.render(plano, camara);
    salida.push(destino.texture);
    cuatro.forEach((t) => t.dispose());
  }
  renderer.setRenderTarget(null);
  plano.geometry.dispose();
  material.dispose();
  return salida;
}

/** Dibuja la columna en `lienzo`. Devuelve `pintar(giro, cabeceo, ladeo)`, todo en grados. */
export async function crearEscena(lienzo: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = NoToneMapping;
  renderer.outputColorSpace = LinearSRGBColorSpace;      // la curva AgX ya devuelve sRGB
  renderer.info.autoReset = true;

  const ligero = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
  // el mármol, con la nitidez que pide el tamaño al que se ve
  const alturaPx = lienzo.clientHeight * Math.min(devicePixelRatio || 1, 2);
  const ladoMarmol = alturaPx > 1150 && !ligero ? 4096 : alturaPx > 600 ? 2048 : 1024;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const [gltf, agx, marmol, hueco, fija, ...grises] = await Promise.all([
    pedir(modelo).then((r) => r.arrayBuffer()).then((b) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b, '')),
    cargarAgx(),
    cargarMapa('marmol', ladoMarmol, false, aniso),
    cargarMapa('hueco', 1024, true, aniso),
    cargarMapa('luz0', ligero ? 1024 : 2048, false, aniso, false),
    ...Array.from({ length: MAPAS_LUZ }, (_, k) => cargarMapa(`luz${k + 1}`, 1024, true, 1)),
  ]);

  const luces = juntar(renderer, grises, aniso);

  // ---- sol y contraluz: un mapa de sombras para cada uno, juntos en la misma textura
  const { key, rim, fill } = datos.luces;
  const luzDe = (l: typeof key) => new Vector3().fromArray(l.color).multiplyScalar(l.energia);
  const haciaDe = (l: typeof key) => new Vector3().fromArray(l.hacia).normalize();
  const radioDe = (l: typeof key) => Math.tan(l.angulo * 0.5 * RAD);
  const anchoS = 3.3, altoS = 8.3, alcance = 12;
  const pxS = ligero ? new Vector2(896, 2048) : new Vector2(1536, 3840);
  const centro = new Vector3(0, ALTURA / 2, 0);
  const focos = [key, rim].map((l) => {
    const cam = new OrthographicCamera(-anchoS / 2, anchoS / 2, altoS / 2, -altoS / 2, 0, alcance);
    cam.position.copy(centro).addScaledVector(haciaDe(l), alcance / 2);
    cam.lookAt(centro);
    cam.updateMatrixWorld(true);
    const matriz = new Matrix4().makeScale(0.5, 0.5, alcance / 2).setPosition(0.5, 0.5, alcance / 2)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    return { cam, matriz };
  });
  const hondo = new DepthTexture(pxS.x * 2, pxS.y, UnsignedIntType);
  hondo.minFilter = hondo.magFilter = NearestFilter;
  const sombra = new WebGLRenderTarget(pxS.x * 2, pxS.y, { depthTexture: hondo, minFilter: NearestFilter, magFilter: NearestFilter });

  // ---- material
  const curva = Array.from({ length: MAPAS_LUZ }, () => new Vector3());
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vertice,
    fragmentShader: fragmento,
    side: FrontSide,
    defines: { BUSCA: ligero ? 10 : 16, FILTRA: ligero ? 18 : 32 },
    uniforms: {
      tMarmol: { value: marmol }, tHueco: { value: hueco }, tLuzFija: { value: fija }, tLuz: { value: luces }, tAgx: { value: agx },
      uCurva: { value: curva }, uTope: { value: luz.tope },
      tSombra: { value: hondo }, uSolar: { value: focos.map((f) => f.matriz) }, uMetros: { value: new Vector2(anchoS, altoS) },
      uAlcance: { value: alcance }, uRadio: { value: new Vector2(radioDe(key), radioDe(rim)) },
      uSolHacia: { value: haciaDe(key) }, uSolLuz: { value: luzDe(key) },
      uContraHacia: { value: haciaDe(rim) }, uContraLuz: { value: luzDe(rim) },
      uRellenoHacia: { value: haciaDe(fill) }, uRellenoLuz: { value: luzDe(fill) },
      uCielo: { value: new Vector3().fromArray(datos.cielo.color).multiplyScalar(datos.cielo.fuerza) },
    },
  });
  const matSombra = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: verticeSombra, fragmentShader: fragmentoSombra });

  // ---- escena: `postura` se inclina hacia el cursor, `columna` gira sobre su eje
  const escena = new Scene();
  const postura = new Group();
  const columna = new Group();
  escena.add(postura.add(columna));
  gltf.scene.traverse((o) => { if (o instanceof Mesh) { o.material = material; o.frustumCulled = false; } });
  columna.add(gltf.scene);

  // ---- cámara: la misma con la que se hizo la imagen fija en Cycles
  const { fov, alto, centro: zc, elevacion } = datos.camara;
  const camara = new PerspectiveCamera(fov, 1, 1, 80);
  const d = alto / (2 * Math.tan(fov * RAD / 2));
  camara.position.set(0, zc + d * Math.sin(elevacion * RAD), d * Math.cos(elevacion * RAD));
  camara.lookAt(0, zc, 0);

  let calidad = 1;
  function medir() {
    const { clientWidth: w, clientHeight: h } = lienzo;
    if (!w || !h) return;
    // el lienzo es pequeño: se dibuja siempre al doble para que los bordes queden finos
    renderer.setPixelRatio((ligero ? Math.min(devicePixelRatio || 1, 2) : 2) * calidad);
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    camara.updateProjectionMatrix();
  }

  function curvas(giro: number) {
    const n = luz.angulos, x = ((giro / 360) % 1 + 1) % 1 * n;
    const i = Math.floor(x), t = x - i;
    const w = [((-t + 2) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((-3 * t + 4) * t + 1) * t / 2, (t - 1) * t * t / 2];
    luz.curvas.forEach((c, k) => {
      curva[k].set(0, 0, 0);
      w.forEach((p, j) => {
        const q = c[(i - 1 + j + n) % n];
        curva[k].x += p * q[0]; curva[k].y += p * q[1]; curva[k].z += p * q[2];
      });
    });
  }

  function pintar(giro: number, cabeceo = 0, ladeo = 0) {
    columna.rotation.y = giro * RAD;
    postura.rotation.set(cabeceo * RAD, 0, ladeo * RAD);
    curvas(giro);
    escena.overrideMaterial = matSombra;
    focos.forEach((f, i) => {
      sombra.viewport.set(i * pxS.x, 0, pxS.x, pxS.y);
      sombra.scissor.copy(sombra.viewport);
      sombra.scissorTest = true;
      renderer.setRenderTarget(sombra);
      renderer.render(escena, f.cam);
    });
    escena.overrideMaterial = null;
    renderer.setRenderTarget(null);
    renderer.render(escena, camara);
  }

  /** Multiplica la resolución; devuelve false cuando ya no se puede bajar más. */
  function escalar(factor: number) {
    if (factor < 1 && calidad < 0.6) return false;
    calidad *= factor;
    medir();
    return true;
  }

  medir();
  return { pintar, medir, escalar, renderer };
}
