import { district, random, STUDY_HOURS } from '../dist/district.mjs';
import { buildStudy } from '../dist/physics.mjs';

export const DAYS = [80, 172, 266, 355];
export const TRAIN_COUNT = 96;
export const TEST_COUNT = 24;
export const BUDGET = 20;

// Draw whole districts, never individual sites. Geometric augmentation changes
// the street widths, orientation, and building heights while preserving a
// consistent mapping of pedestrian routes, planting sites and existing trees.
export function makeCase(seed, day, augment = true) {
  const scene = district(seed);
  if (augment) {
    const rng = random(Math.imul(seed, 2654435761));
    const sx = (0.92 + 0.16 * rng()) * (rng() > 0.5 ? 1 : -1);
    const sz = (0.92 + 0.16 * rng()) * (rng() > 0.5 ? 1 : -1);
    const transpose = rng() > 0.5;
    const sy = 0.85 + 0.3 * rng();
    for (const group of [scene.buildings, scene.trees, scene.candidates, scene.samples]) {
      for (const item of group) {
        const { x, z } = item;
        item.x = (transpose ? z : x) * sx;
        item.z = (transpose ? x : z) * sz;
      }
    }
    for (const b of scene.buildings) {
      const { w, d } = b;
      b.w = (transpose ? d : w) * Math.abs(sx);
      b.d = (transpose ? w : d) * Math.abs(sz);
      b.h *= sy;
    }
    // These display-only arrays use the untransformed frame.
    delete scene.parks;
    delete scene.routes;
  }
  const study = buildStudy(scene, day, STUDY_HOURS);
  const labels = study.hits.map(list => {
    let weight = 0;
    for (const k of list) weight += study.weights[k];
    return weight / study.total;
  });
  return { scene, study, day, seed, labels };
}

export function* cases(split) {
  if (split === 'demo') {
    for (const seed of [142, 206, 315]) {
      for (const day of DAYS) yield makeCase(seed, day, false);
    }
    return;
  }
  if (split !== 'train' && split !== 'test') throw new Error('Unknown district split');
  const start = split === 'train' ? 1000 : 9000;
  const count = split === 'train' ? TRAIN_COUNT : TEST_COUNT;
  for (let i = 0; i < count; i++) yield makeCase(start + i, DAYS[i % DAYS.length]);
}
