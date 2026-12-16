// The 3-D models the game points at must exist, and the animation clips named in config must really be
// inside the .glb files. (A typo here would silently leave an animal frozen.)
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { ANIMALS } from '@/config/animals';
import { DECOR_PACKS } from '@/config/cosmetics';
import { ZOO_SCENERY, ZOO_WORLD } from '@/config/zoo';

const PUBLIC = fileURLToPath(new URL('../../public/', import.meta.url));

interface GlbInfo { animations: string[]; skinned: boolean }
function readGlb(model: string): GlbInfo {
  const buf = readFileSync(PUBLIC + model);
  expect(buf.toString('ascii', 0, 4), `${model} is a binary glTF`).toBe('glTF');
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8')) as { animations?: { name: string }[]; skins?: unknown[] };
  return { animations: (json.animations ?? []).map((a) => a.name), skinned: (json.skins ?? []).length > 0 };
}

describe('animal models', () => {
  test.each(ANIMALS.filter((a) => a.model).map((a) => [a.id, a.model!] as const))('%s: file exists and has every clip named in config', (id, model) => {
    expect(existsSync(PUBLIC + model), model).toBe(true);
    const glb = readGlb(model);
    const def = ANIMALS.find((a) => a.id === id)!;
    for (const c of def.clips) expect(glb.animations, `${id} → ${c.name}`).toContain(c.name);
    expect(glb.skinned, `${id} is rigged`).toBe(true);
    // care animations must point at real clip ids
    for (const clip of Object.values(def.careClips)) expect(def.clips.map((c) => c.id), `${id} care clip ${clip}`).toContain(clip);
  });
});

describe('zoo world and props', () => {
  const props = [
    ...Object.values(ZOO_WORLD.models),
    ...ZOO_SCENERY.map((p) => p.model),
    ...DECOR_PACKS.flatMap((p) => p.pieces.map((x) => x.model)),
  ];
  test.each([...new Set(props)])('%s exists and is a static (un-rigged) model', (model) => {
    expect(existsSync(PUBLIC + model), model).toBe(true);
    // static props are baked together into a few meshes, which only works for models with no skeleton
    expect(readGlb(model).skinned, model).toBe(false);
  });
});
