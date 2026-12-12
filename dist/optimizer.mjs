/**
 * HELIOS planting optimizer. Scores are fractions in [0, 1].
 *
 * Stage 1 predicts a tree's standalone improvement with a compact regression
 * ensemble. Stage 2 uses only the exact, simulated sample hits when deciding
 * between shortlisted trees. No predicted scores are summed to report shade.
 */
import { sun } from './physics.mjs';
import { model } from './model.mjs';

export const featureNames = [
  'softPotential', 'softExposed', 'nearDemand', 'nearExposed', 'wideExposed',
  'early', 'midMorning', 'midday', 'midAfternoon', 'late', 'variability',
  'nearestOverRadius', 'radius', 'heightOverRadius', 'noonSine',
];

/**
 * Five coarse, soft footprints summarize a site without reading any candidate
 * hit lists. A 17-step target is available only in training and verification.
 * This intentionally shares the existing district's daylight mask with the
 * physical scorer. Demand close to an already shaded path is less useful.
 */
export function siteFeatures(scene, day, { base, weights, hours, total }) {
  const samples = scene.samples;
  const n = samples.length;
  if (!n || !hours.length || !(total > 0)) {
    return scene.candidates.map(() => featureNames.map(() => 0));
  }
  const demand = new Float64Array(n);
  const exposed = new Float64Array(n);
  for (let t = 0, k = 0; t < hours.length; t++) {
    for (let j = 0; j < n; j++, k++) {
      demand[j] += weights[k];
      if (!base[k]) exposed[j] += weights[k];
    }
  }
  const anchors = Array.from({ length: 5 }, (_, i) => {
    const t = Math.floor(((i + 0.5) * hours.length) / 5);
    return { offset: t * n, ...sun(day, hours[t]) };
  });
  let anchorWeight = 0;
  for (const a of anchors) {
    for (let j = 0; j < n; j++) anchorWeight += weights[a.offset + j];
  }
  const normalizer = anchorWeight ? 1 / anchorWeight : 0;
  const noonSine = sun(day, 12).y;
  return scene.candidates.map(site => {
    const { x, z, r, y } = site;
    const r2 = r * r;
    let demandNear = 0, exposedNear = 0, exposedWide = 0, nearest = Infinity;
    for (let j = 0; j < n; j++) {
      const dx = samples[j].x - x, dz = samples[j].z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < nearest) nearest = d2;
      if (d2 <= r2) {
        demandNear += demand[j];
        exposedNear += exposed[j];
      }
      if (d2 <= 4 * r2) exposedWide += exposed[j];
    }
    let potential = 0, available = 0, squared = 0;
    const bins = [];
    for (const a of anchors) {
      let bin = 0;
      if (a.y > 0) {
        const cx = x - y * a.x / a.y;
        const cz = z - y * a.z / a.y;
        // Ray-distance kernel with soft shoulders from 0.55 to 1.45 r².
        // A circumscribing box avoids unnecessary work at distant samples.
        const reach = 1.21 * r / a.y;
        for (let j = 0; j < n; j++) {
          const dx = samples[j].x - cx, dz = samples[j].z - cz;
          if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
          const along = dx * a.x + dz * a.z;
          const q = (dx * dx + dz * dz - along * along) / r2;
          if (q >= 1.45) continue;
          const k = a.offset + j;
          const contribution = weights[k] * Math.min(1, (1.45 - q) / 0.9);
          potential += contribution;
          if (!base[k]) bin += contribution;
        }
      }
      bin *= 5 * normalizer;
      bins.push(bin);
      available += bin / 5;
      squared += bin * bin / 5;
    }
    return [
      potential * normalizer, available, demandNear / total, exposedNear / total,
      exposedWide / total, ...bins, Math.sqrt(Math.max(0, squared - available ** 2)),
      Math.sqrt(nearest) / r, r, y / r, noonSine,
    ];
  });
}

// Tree encoding: a leaf is a number. Internal nodes are [column, cut, left, right].
export function treeValue(tree, row) {
  let node = tree;
  while (typeof node !== 'number') {
    node = row[node[0]] <= node[1] ? node[2] : node[3];
  }
  return node;
}

export function predict(row, ensemble = model) {
  let value = ensemble.bias;
  for (const tree of ensemble.trees) value += treeValue(tree, row);
  return Math.min(1, Math.max(0, value));
}

export function rank(scores) {
  return scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b);
}

function constraints(study, budget, locked) {
  if (!Number.isInteger(budget) || budget < 0) throw new RangeError('Invalid tree budget');
  const size = study.hits.length;
  const chosen = [...new Set(locked)];
  if (chosen.some(i => !Number.isInteger(i) || i < 0 || i >= size)) {
    throw new RangeError('Unknown locked tree');
  }
  if (chosen.length > budget) throw new RangeError('Locked trees exceed the budget');
  return { count: Math.min(size, budget), chosen };
}

/** Exact marginal-gain greedy over a specified pool, optionally followed by swaps. */
export function solvePool(study, budget, locked, pool, maxSwaps = 0) {
  const { hits, weights } = study;
  const { count, chosen } = constraints(study, budget, locked);
  const fixed = chosen.length;
  const included = new Uint8Array(hits.length);
  const multiplicity = new Uint32Array(weights.length);
  const gain = i => {
    let sum = 0;
    const list = hits[i];
    for (let p = 0; p < list.length; p++) {
      const k = list[p];
      if (!multiplicity[k]) sum += weights[k];
    }
    return sum;
  };
  function update(i, delta) {
    included[i] = delta > 0 ? 1 : 0;
    for (const k of hits[i]) multiplicity[k] += delta;
  }
  for (const i of chosen) update(i, 1);
  while (chosen.length < count) {
    let best = -1, value = -1;
    for (const i of pool) {
      if (included[i]) continue;
      const next = gain(i);
      if (next > value || (next === value && i < best)) {
        best = i;
        value = next;
      }
    }
    if (best < 0) throw new RangeError('Candidate pool too small for this budget');
    chosen.push(best);
    update(best, 1);
  }
  let swaps = 0;
  while (swaps < maxSwaps) {
    let out = -1, replace = -1, improvement = 1e-12 * study.total;
    for (let j = fixed; j < chosen.length; j++) {
      const i = chosen[j];
      update(i, -1);
      const loss = gain(i);
      for (const other of pool) {
        if (other === i || included[other]) continue;
        const delta = gain(other) - loss;
        if (delta > improvement) {
          out = j;
          replace = other;
          improvement = delta;
        }
      }
      update(i, 1);
    }
    if (out < 0) break;
    update(chosen[out], -1);
    chosen[out] = replace;
    update(replace, 1);
    swaps++;
  }
  return { ids: chosen, swaps };
}

/** Reference strategy: full pool, exact marginal utility, no learned pruning. */
export function greedy(study, budget, locked = []) {
  return solvePool(study, budget, locked, [...study.hits.keys()]).ids;
}

export const SHORTLIST_FRACTION = 0.4;
export const SWAP_LIMIT = 8;

export function shortlistFor(scores, budget, locked = []) {
  const count = Math.max(budget, Math.ceil(SHORTLIST_FRACTION * scores.length));
  return [...new Set([...locked, ...rank(scores)])].slice(0, count);
}

export function optimize(scene, day, study, budget, locked = []) {
  const { count, chosen } = constraints(study, budget, locked);
  if (scene.candidates.length !== study.hits.length) {
    throw new RangeError('Candidate and study sizes differ');
  }
  const rows = siteFeatures(scene, day, study);
  const predictions = rows.map(row => study.total > 0 ? predict(row) : 0);
  const shortlist = shortlistFor(predictions, count, chosen);
  const plan = solvePool(study, count, chosen, shortlist, SWAP_LIMIT);
  return { ...plan, predictions, shortlist };
}
