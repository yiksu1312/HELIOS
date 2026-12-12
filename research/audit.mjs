/**
 * Independent checks for the unedited Campus Core example.
 * Run from the project root with node research/audit.mjs [--check].
 * This file is offline evaluation code, never imported by the browser.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { district, random, STUDY_HOURS } from '../dist/district.mjs';
import { buildStudy, evaluate, sun } from '../dist/physics.mjs';
import { greedy, optimize } from '../dist/optimizer.mjs';

const seed = 142, day = 172, budget = 20, controlSeed = 671482, trials = 1000;
const scene = district(seed);
const study = buildStudy(scene, day, STUDY_HOURS);
const score = ids => evaluate(study, ids).coverage;
const reference = greedy(study, budget);
const proposed = optimize(scene, day, study, budget).ids;
for (const plan of [reference, proposed]) {
  assert.equal(plan.length, budget);
  assert.equal(new Set(plan).size, budget);
}

// Each draw samples a suffix without replacement. Repeated plans between
// draws are allowed. The controls do not see the ranking or the hit lists.
function controls() {
  const rng = random(controlSeed);
  const threshold = score(proposed) - 1e-12;
  const results = [];
  for (let i = 0; i < trials; i++) {
    const pool = Array.from(scene.candidates.keys());
    for (let a = 0; a < budget; a++) {
      const b = a + Math.floor(rng() * (pool.length - a));
      [pool[a], pool[b]] = [pool[b], pool[a]];
    }
    results.push(score(pool.slice(0, budget)));
  }
  results.sort((a, b) => a - b);
  const quantile = q => results[Math.ceil(q * trials) - 1];
  return {
    seed: controlSeed, trials,
    mean: results.reduce((a, b) => a + b, 0) / trials,
    p05: quantile(.05), median: quantile(.50), p95: quantile(.95), max: results.at(-1),
    atLeastProposed: results.filter(x => x >= threshold).length
  };
}

// Upper bound on any completion of a partial plan: add its k largest
// remaining individual gains. Overlap can only decrease the true gain.
// This exhaustive include/exclude search is restricted to the default case.
function certify() {
  const { weights, hits, total, baseline } = study;
  const counts = new Uint8Array(weights.length);
  function gain(id) {
    let sum = 0;
    for (const k of hits[id]) if (!counts[k]) sum += weights[k];
    return sum / total;
  }
  const order = hits.map((_, id) => ({ id, gain: gain(id) })).sort((a, b) => b.gain - a.gain);
  const standaloneCeiling = Math.min(1, order.slice(0, budget).reduce((n, x) => n + x.gain, baseline));
  const tolerance = 1e-12;
  let ids = [...reference], best = score(ids), nodes = 0;
  const chosen = [];
  function search(start, coverage) {
    nodes++;
    const open = budget - chosen.length;
    if (open === 0) {
      if (coverage > best + tolerance) {
        best = coverage;
        ids = [...chosen];
      }
      return;
    }
    if (start + open > order.length) return;
    // Cheap global bound first, then tighter bound for the current union.
    let upper = coverage;
    for (let i = start; i < start + open; i++) upper += order[i].gain;
    if (upper <= best + tolerance) return;
    const gains = order.slice(start).map(x => gain(x.id)).sort((a, b) => b - a);
    if (gains.slice(0, open).reduce((n, g) => n + g, coverage) <= best + tolerance) return;
    const id = order[start].id;
    const next = coverage + gain(id);
    chosen.push(id);
    for (const k of hits[id]) counts[k]++;
    search(start + 1, next);
    for (const k of hits[id]) counts[k]--;
    chosen.pop();
    search(start + 1, coverage);
  }
  search(0, baseline);
  assert.ok(Math.abs(score(ids) - best) < tolerance);
  assert.ok(best <= standaloneCeiling + tolerance && score(proposed) <= best + tolerance);
  return { ids, coverage: score(ids), tolerance, nodes, standaloneCeiling };
}

// Independent forward-ray occlusion test. Neither ground projection hulls
// nor the app's ellipse/box containment routines are used here.
function blocksTower(x, z, s, box) {
  let enter = 0, leave = box.h / s.y;
  const dx = box.x - x, dz = box.z - z;
  if (Math.abs(s.x) < 1e-13) {
    if (Math.abs(dx) > box.w / 2) return false;
  } else {
    const a = (dx - box.w / 2) / s.x, b = (dx + box.w / 2) / s.x;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave + 1e-10) return false;
  }
  if (Math.abs(s.z) < 1e-13) {
    if (Math.abs(dz) > box.d / 2) return false;
  } else {
    const a = (dz - box.d / 2) / s.z, b = (dz + box.d / 2) / s.z;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter <= leave + 1e-10;
}

function hitsCrown(x, z, s, tree) {
  const dx = tree.x - x, dz = tree.z - z;
  const t = Math.max(0, dx * s.x + tree.y * s.y + dz * s.z);
  return (dx - t*s.x)**2 + (tree.y - t*s.y)**2 + (dz - t*s.z)**2 <= tree.r**2 + 1e-10;
}

function validate(subdivisions, hours, scale) {
  // Split each 2 m sidewalk cell into equal new cells. Keep its original
  // demand density and divide the original weight evenly among children.
  const points = [];
  for (const r of scene.routes) {
    for (let i = r.start; i < r.end; i++) {
      const p = scene.samples[i];
      for (let j = 0; j < subdivisions; j++) {
        const delta = (2*j + 1) / subdivisions - 1;
        points.push({
          x: p.x + (r.vertical ? 0 : delta),
          z: p.z + (r.vertical ? delta : 0),
          weight: p.weight / subdivisions
        });
      }
    }
  }
  assert.equal(points.length, subdivisions * scene.samples.length);
  const planted = proposed.map(i => scene.candidates[i]).map(t => ({ ...t, r: t.r * scale }));
  const check = subdivisions === 1 && hours === STUDY_HOURS && scale === 1;
  const mask = check ? evaluate(study, proposed).mask : null;
  let n = 0, base = 0, extra = 0, total = 0;
  for (const hour of hours) {
    const s = sun(day, hour);
    assert.ok(s.y > 0);
    for (const {x, z, weight} of points) {
      const existing = scene.buildings.some(b => blocksTower(x, z, s, b)) ||
        scene.trees.some(t => hitsCrown(x, z, s, t));
      const added = !existing && planted.some(t => hitsCrown(x, z, s, t));
      if (check) {
        assert.equal(Number(existing), study.base[n]);
        assert.equal(Number(existing || added), mask[n]);
      }
      if (existing) base += weight;
      if (added) extra += weight;
      total += weight;
      n++;
    }
  }
  return {
    crownScale: scale, spatialStepM: 2 / subdivisions, times: hours.length, observations: n,
    baseline: base / total, coverage: (base + extra) / total, gain: extra / total
  };
}

// 96 disjoint five-minute intervals. The first timestamp is 09:02:30.
// This is a midpoint integral rather than a repeated endpoint average.
const fineHours = Array.from({ length: 96 }, (_, i) => 9 + (i + 0.5) / 12);
const coarse = validate(1, STUDY_HOURS, 1);
const fine = validate(4, fineHours, 1);
const certificate = certify();
assert.ok(Math.abs(coarse.coverage - score(proposed)) < certificate.tolerance);
const audit = {
  protocol: { seed, day, budget, candidates: scene.candidates.length, units: 'fractions' },
  proposed: { ids: proposed, coverage: score(proposed) },
  fullPoolGreedy: { ids: reference, coverage: score(reference) },
  random: controls(),
  certificate,
  independentChecks: {
    originalGrid: coarse,
    finerSpaceOnly: validate(4, STUDY_HOURS, 1),
    finerSpaceAndTime: fine,
    smallerNewCrowns: validate(4, fineHours, 0.8),
    largerNewCrowns: validate(4, fineHours, 1.2)
  }
};
const output = new URL('./audit.json', import.meta.url);
const json = JSON.stringify(audit, (_, v) => typeof v === 'number' ? +v.toPrecision(12) : v, 2) + '\n';
if (process.argv.includes('--check')) {
  assert.deepEqual(JSON.parse(json), JSON.parse(readFileSync(output, 'utf8')));
  console.log('Campus Core audit reproduced.');
} else {
  writeFileSync(output, json);
  console.log(json);
}
