// Packs a GLB for the page: meshopt, positions at 14 bits. Keeps vertex colours and light-map coordinates that no texture uses.
//   node art/pack.mjs in.glb out.glb [--color BITS] [--uv BITS]
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, quantize, prune, dedup, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const [src, out] = process.argv.slice(2), bits = (k) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : undefined; };
const color = bits('--color'), uv = bits('--uv');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(src);
await doc.transform(
  dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] }), prune({ keepAttributes: true }), resample(),
  quantize({ quantizePosition: 14, quantizeNormal: 10, ...(color ? { quantizeColor: color } : {}), ...(uv ? { quantizeTexcoord: uv } : {}) }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
