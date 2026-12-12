import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { district, STUDY_HOURS } from '../dist/district.mjs';
import { buildStudy, evaluate } from '../dist/physics.mjs';
import { benchmark, model } from '../dist/model.mjs';
import { greedy, optimize, solvePool, siteFeatures, predict,
  rank, featureNames } from '../dist/optimizer.mjs';
import { cases } from '../research/cases.mjs';
import { train } from '../research/boost.mjs';

const scene = district(142);
const study = buildStudy(scene, 172, STUDY_HOURS);

test('reproducible plan and reference, exact spend and no duplicate selections', () => {
  const first = optimize(scene, 172, study, 20);
  assert.deepEqual(first, optimize(scene, 172, study, 20));
  assert.equal(first.ids.length, 20);
  assert.equal(new Set(first.ids).size, 20);
  assert.ok(first.ids.every(i => first.shortlist.includes(i)));
  assert.ok(first.predictions.every(x => x >= 0 && x <= 1));
  assert.equal(first.predictions.length, scene.candidates.length);
  assert.ok(evaluate(study, first.ids).coverage > study.baseline);
  const gains = first.ids.map(i => evaluate(study, [i]).coverage - study.baseline);
  const actual = evaluate(study, first.ids).coverage - study.baseline;
  assert.ok(actual <= gains.reduce((sum, x) => sum + x, 0) + 1e-12);
});

test('input checks, empty plans, budget saturation and preserving locked selections', () => {
  assert.deepEqual(greedy(study, 0), []);
  assert.deepEqual(optimize(scene, 172, study, 0).ids, []);
  assert.equal(greedy(study, 1000).length, scene.candidates.length);
  const locked = [5, 0, 13, 7];
  const plan = optimize(scene, 172, study, 10, [...locked, 5]);
  assert.deepEqual(plan.ids.slice(0, locked.length), locked);
  assert.equal(plan.ids.length, 10);
  assert.deepEqual(optimize(scene, 172, study, 4, locked).ids, locked);
  assert.throws(() => greedy(study, -1), RangeError);
  assert.throws(() => greedy(study, 1, [0, 1]), RangeError);
  assert.throws(() => greedy(study, 1, [-1]), RangeError);
  assert.throws(() => greedy(study, 1, [scene.candidates.length]), RangeError);
  assert.throws(() => solvePool(study, 2, [], [0]), RangeError);
});

test('a one-for-one exchange escapes a deliberately suboptimal greedy solution', () => {
  const overlap = {
    weights: Float64Array.of(1, 1, 1, 1, 1, 1), total: 6,
    hits: [Uint32Array.of(0, 1, 2, 3), Uint32Array.of(0, 1, 4), Uint32Array.of(2, 3, 5)],
  };
  assert.deepEqual(greedy(overlap, 2), [0, 1]);
  const improved = solvePool(overlap, 2, [], [0, 1, 2], 8);
  assert.deepEqual(improved.ids.sort(), [1, 2]);
  assert.equal(improved.swaps, 1);
  assert.equal(solvePool(overlap, 2, [0], [0, 1, 2], 8).swaps, 0);
  const weighted = { ...overlap, weights: Float64Array.of(1, 1, 1, 1, 6, 7), total: 17 };
  assert.deepEqual(greedy(weighted, 2), [2, 1]);
});

test('no incident sun means zero predicted and measured improvement', () => {
  const night = buildStudy(scene, 355, [0, 1, 2]);
  const result = optimize(scene, 355, night, 10);
  assert.ok(result.predictions.every(x => x === 0));
  assert.equal(evaluate(night, result.ids).coverage, 0);
});

test('regression features cannot inspect per-candidate labels', () => {
  const { base, weights, total, hours } = study;
  const blind = { base, weights, total, hours,
    get hits() { throw new Error('Candidate hit leakage'); } };
  const rows = siteFeatures(scene, 172, blind);
  assert.equal(rows.length, scene.candidates.length);
  assert.ok(rows.every(r => r.length === featureNames.length && r.every(Number.isFinite)));
  assert.deepEqual(rows, siteFeatures(scene, 172, study));
  assert.deepEqual(rows.map(row => predict(row)), optimize(scene, 172, study, 20).predictions);
});

test('training learns a discontinuity and is deterministic', () => {
  const rows = Array.from({ length: 80 }, (_, i) => [i / 80, i % 2]);
  const target = rows.map(([x]) => x < 0.5 ? 0.03 : 0.08);
  const config = { bins: 128, treeCount: 24, depth: 2, minLeaf: 3, eta: 0.25 };
  const tree = train(rows, target, config);
  assert.deepEqual(tree, train(rows, target, config));
  assert.ok(rows.every((row, i) => Math.abs(predict(row, tree) - target[i]) < 0.0001));
  assert.equal(model.trees.length, benchmark.treeCount);
});

test('generated model reproduces all held-out rows and published summary', () => {
  const data = JSON.parse(readFileSync(new URL('../research/benchmark.json', import.meta.url)));
  assert.deepEqual(data.summary, benchmark);
  const seen = new Set();
  let totalSites = 0, absoluteError = 0, lift = 0, recall = 0;
  for (const { scene, study, labels, seed, day } of cases('test')) {
    assert.ok(seed >= 9000 && !seen.has(seed));
    seen.add(seed);
    const result = optimize(scene, day, study, benchmark.budget);
    const expected = data.heldOut.find(row => row.seed === seed);
    const gain = 100 * (evaluate(study, result.ids).coverage - study.baseline);
    assert.ok(Math.abs(expected.hybridPP - gain) < 1e-8);
    for (let i = 0; i < labels.length; i++) {
      absoluteError += Math.abs(labels[i] - result.predictions[i]);
    }
    totalSites += labels.length;
    lift += gain;
    const top = rank(labels).slice(0, benchmark.budget);
    recall += top.filter(i => result.shortlist.includes(i)).length / top.length;
  }
  assert.equal(seen.size, benchmark.testDistricts);
  assert.equal(totalSites, benchmark.testSites);
  assert.ok(Math.abs(100 * absoluteError / totalSites - benchmark.maePP) < 1e-6);
  assert.ok(Math.abs(lift / seen.size - benchmark.hybridPP) < 1e-6);
  assert.ok(Math.abs(100 * recall / seen.size - benchmark.recallPct) < 1e-6);
});
