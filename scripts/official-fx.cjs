'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const lockFile=process.env.PGR_OFFICIAL_FX_LOCK?path.resolve(process.env.PGR_OFFICIAL_FX_LOCK):path.resolve(__dirname,'../official-fx.lock.json');
const root = path.resolve(__dirname, '..');
const digest = data => createHash('sha256').update(data).digest('hex');
const assetName = /^(?:official-fx\/[a-f0-9]{24}\.gz|official-role\/(?:[0-9]{7}\.gz|[0-9]{6}\.png))$/;

// The sidecar belongs to a particular verified release. Other releases
// keep the providers above. Worktrees sharing a release also share its data.
async function openOfficialFx(release, releaseManifest) {
  const lock=JSON.parse(await fs.readFile(lockFile,'utf8'));
  if (lock.releaseManifest !== releaseManifest) return null;
  const relative = path.relative('private', lock.path);
  if (!relative.startsWith('official-fx' + path.sep) || relative.split(path.sep).includes('..')) {
    throw Error('Invalid official FX resource directory');
  }
  const candidates = [
    path.join(root, lock.path),
    path.resolve(release, '..', '..', relative),
  ];
  let directory, body;
  for (const candidate of new Set(candidates)) {
    try {
      body = await fs.readFile(path.join(candidate,'manifest.json'));
      directory = await fs.realpath(candidate);
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  if (!directory) return null;
  if (digest(body) !== lock.manifestSha256) throw Error('Official FX manifest digest mismatch');
  const metadata = JSON.parse(body);
  if (metadata.format !== 1 || metadata.releaseManifest !== releaseManifest ||
      !metadata.catalog?.index || !metadata.catalog?.drama || !metadata.files) {
    throw Error('Incompatible official FX manifest');
  }
  const files = new Map(Object.entries(metadata.files));
  for (const [name, entry] of files) {
    if (!assetName.test(name) || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        !Number.isSafeInteger(entry.size) || entry.size < 1) throw Error('Invalid official FX artifact');
    if (name.startsWith('official-fx/') && name !== 'official-fx/' + entry.sha256.slice(0,24) + '.gz') {
      throw Error('Invalid official FX content address');
    }
  }
  for (const row of Object.values(metadata.catalog.index)) {
    for (const program of [row,...Object.values(row.variants||{})]) {
      const entry = files.get('official-fx/' + program.file);
      if (!entry || entry.size !== program.bytes) throw Error('Missing official FX packet: ' + row.key);
    }
  }

  async function read(name) {
    const entry = files.get(name);
    if (!entry) return null;
    const file = path.join(directory,name);
    if (await fs.realpath(file) !== file) throw Error('Unexpected link in official FX resources');
    const body = await fs.readFile(file);
    if (body.length !== entry.size || digest(body) !== entry.sha256) throw Error('Official FX resource digest mismatch: ' + name);
    const gzip = name.endsWith('.gz');
    return {body,size:body.length,digest:entry.sha256,gzip,
      type:gzip?'application/json; charset=utf-8':'image/png',
      immutable:name.startsWith('official-fx/')};
  }
  async function verify() {
    let bytes=0;
    for(const name of files.keys()) bytes+=(await read(name)).size;
    return {effects:Object.keys(metadata.catalog.index).length,files:files.size,bytes};
  }
  const script='window.PGROfficialFXData='+JSON.stringify({
    catalog:metadata.catalog,roleEffectOrigins:metadata.roleEffectOrigins||{}
  })+';';
  return {script,read,verify};
}

module.exports={openOfficialFx};
