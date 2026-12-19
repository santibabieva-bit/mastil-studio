import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';

const weights = '5c90dfd2-34c22ccb.th';
const sha256 = '34c22ccb381c6f9fdbf324f04e1e2fe21aaaf293f5ded163a162697ff9a02ddd';
const config = 'htdemucs_6s.yaml';
const yaml = "models: ['5c90dfd2']";
const url = 'https://dl.fbaipublicfiles.com/demucs/hybrid_transformer/' + weights;
const valid = bytes => createHash('sha256').update(bytes).digest('hex') === sha256;

export async function inspectModel(dir) {
  const path = join(dir, weights);
  const model = await stat(path).catch(() => null);
  const text = await readFile(join(dir, config), 'utf8').catch(() => '');
  const hasWeights = model?.size === 54996327 && valid(await readFile(path));
  const hasConfig = text.trim() === yaml;
  return { hasWeights, hasConfig, ready: hasWeights && hasConfig };
}

async function install(path, bytes) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, bytes, { flag:'wx' });
    await rename(temp, path);
  } finally {
    await rm(temp, { force:true });
  }
}

export async function installModel(dir, download = fetch) {
  const state = await inspectModel(dir);
  await mkdir(dir, { recursive:true });
  if (!state.hasWeights) {
    const response = await download(url, { signal:AbortSignal.timeout(180000) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!valid(bytes)) throw new Error('SHA-256');
    await install(join(dir, weights), bytes);
  }
  if (!state.hasConfig) await install(join(dir, config), yaml + '\n');
  return inspectModel(dir);
}

export const modes = new Map([
  ['deformer', ['deformer']],
  ['fast', ['demucs']], ['high', ['bs']], ['guitar', ['mel']], ['ensemble', ['demucs', 'bs', 'mel']],
]);

const packs = new Map([
  ['deformer', {
    dir: '.',
    files: [
      ['deformer-source.zip', '8ca8b6263a51024a752e9b79ab038112449ae109cd4439525894c34deecb68e3',
        'https://codeload.github.com/facebookresearch/DeFormer/zip/5adac7a7b51dab825457565a207fcfaae3d838cd'],
      ['deformer_m.pt', '71e7349625f591af13ecfb2a6dee3411f80609be7066bb278826ef0952d6f7ae',
        'https://huggingface.co/facebook/DeFormer/resolve/5e8783ca563f997dc697bc10c0241a1e42d63ee7/deformer_m.pt'],
    ],
  }],
  ['bs', {
    dir: '../models_bsr/roformer-model-bs-roformer-sw-by-jarredou',
    repo: 'enerjazzer/BS-ROFO-SW-Fixed',
    files: [
      ['BS-Rofo-SW-Fixed.yaml', '5fe1a214e3229acfbb772d0fd16e1b668d4ad679807c7e34275ed2af65577cd9'],
      ['BS-Rofo-SW-Fixed.ckpt', '24e7d35ee9c64415673d3fd33e06a67cac2c103c5df6267ba1576459c775916e'],
    ],
  }],
  ['mel', {
    dir: '.', repo:'becruily/mel-band-roformer-guitar',
    files: [
      ['config_guitar_becruily.yaml', 'b681c3f886251b04b666b3f06e87ce65d7ec610e40b5d75915c01782e5444b0e'],
      ['becruily_guitar.ckpt', '83472bbf125774af5282d2e0b86df89eaf2dd45e8a4ec8d68e820ebf3e42a83c'],
    ],
  }],
]);

export async function fileDigest(path) {
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(path)) sha.update(chunk);
  return sha.digest('hex');
}

export async function checkPack(dir, id, installMissing = false) {
  if (id === 'demucs') return (installMissing ? installModel : inspectModel)(dir);
  const pack = packs.get(id);
  if (!pack) throw new Error('Modelo desconocido');
  const folder = join(dir, pack.dir);
  const verified = [];
  for (const [file, hash, source] of pack.files) {
    const target = join(folder, file);
    let ok = await fileDigest(target).catch(() => null) === hash;
    if (!ok && installMissing) {
      await mkdir(folder, { recursive:true });
      const tmp = target + '.' + randomUUID() + '.tmp';
      try {
        const res = await fetch(source ?? 'https://huggingface.co/' + pack.repo + '/resolve/main/' + file,
          { signal: AbortSignal.timeout(900000) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        await pipeline(res.body, createWriteStream(tmp, { flags:'wx' }));
        if (await fileDigest(tmp) !== hash) throw new Error('SHA-256');
        await rename(tmp, target);
        ok = true;
      } finally { await rm(tmp, { force:true }); }
    }
    verified.push(ok);
  }
  return { hasConfig:verified[0], hasWeights:verified[1], ready:verified.every(Boolean) };
}
