// trabajo/columna.raw.glb -> src/assets/columna/columna.glb (simplificada y comprimida con meshopt)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const aqui = (r) => new URL(r, import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(aqui('trabajo/columna.raw.glb'));
await doc.transform(
  weld(), prune({ keepAttributes: true }), dedup(),
  simplify({ simplifier: MeshoptSimplifier, ratio: 0.6, error: 0.00025 }),
  meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }),
);
await io.write(aqui('../src/assets/columna/columna.glb'), doc);
