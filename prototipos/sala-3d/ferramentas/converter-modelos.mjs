// Prepara os modelos 3D para a sala: converte as texturas de um .glb para KTX2 (Basis
// Universal, com mipmaps; continuam comprimidas na placa de vídeo) e regrava a geometria com
// Meshopt. Nada é redimensionado nem simplificado.
// Uso: node ferramentas/converter-modelos.mjs [bau mesa ...]
// Lê referencias/modelos/originais/<nome>.glb e grava public/models/<nome>.glb.
//
// - cor e ORM (oclusão, rugosidade, metal): ETC1S, bem menor; as manchas da madeira não
//   mostram diferença;
// - normais: UASTC com Zstandard (o ETC1S deixa blocos visíveis no brilho do metal).
import { readdirSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { basename, dirname, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ktx2 } from 'ktx2-encoder/gltf-transform';
import sharp from 'sharp';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const origem = join(raiz, 'referencias', 'modelos', 'originais');
const destino = join(raiz, 'public', 'models');
mkdirSync(destino, { recursive: true });

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// o Basis pede lados múltiplos de 4 (as texturas do Tripo são 2048 x 2048)
const imageDecoder = async (bytes) => {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width % 4 || info.height % 4) throw new Error(`textura de ${info.width} x ${info.height}: os lados precisam ser múltiplos de 4`);
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};
const comum = { generateMipmap: true, isKTX2File: true, imageDecoder };
const ETC1S = { isUASTC: false, qualityLevel: 230, compressionLevel: 2 };

const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
const pedidos = process.argv.slice(2);
const nomes = pedidos.length ? pedidos : readdirSync(origem).filter((a) => a.endsWith('.glb')).map((a) => basename(a, '.glb'));
for (const nome of nomes) {
  const de = join(origem, `${nome}.glb`);
  const para = join(destino, `${nome}.glb`);
  const doc = await io.read(de);
  await doc.transform(
    ktx2({ ...comum, ...ETC1S, slots: /^(baseColor|emissive)Texture$/, isPerceptual: true, isSetKTX2SRGBTransferFunc: true }),
    ktx2({ ...comum, ...ETC1S, slots: /^(metallicRoughness|occlusion)Texture$/, isPerceptual: false, isSetKTX2SRGBTransferFunc: false }),
    ktx2({ ...comum, isUASTC: true, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: 1, needSupercompression: true, slots: /^normalTexture$/, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false })
  );
  // o ktx2() só avisa quando uma textura falha: aqui, isso é um erro
  for (const t of doc.getRoot().listTextures()) {
    if (t.getMimeType() !== 'image/ktx2') throw new Error(`${nome}: a textura ${t.getName()} não virou KTX2`);
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(para, doc);
  const texturas = doc.getRoot().listTextures().map((t) => `${t.getName().split('_')[0]} ${mb(t.getImage().byteLength)}`).join(', ');
  console.log(`${nome}: ${mb(statSync(de).size)} → ${mb(statSync(para).size)}  (${texturas})`);
}
