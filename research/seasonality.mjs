/**
 * Plant once, test for a year. This is an external sensitivity study, separate
 * from the 24 held-out training-family districts and the single-day UI.
 */
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { DISTRICTS, district, STUDY_HOURS } from '../dist/district.mjs';
import { buildStudy, evaluate } from '../dist/physics.mjs';
import { greedy, optimize, predict, shortlistFor, siteFeatures,
  solvePool, SWAP_LIMIT } from '../dist/optimizer.mjs';
import { BUDGET, DAYS } from './cases.mjs';

// Each date contributes 1/4 even when winter has fewer sunlit time steps.
// Concatenate disjoint index spaces rather than adding marginal tree effects.
function fourDatePlan(scene) {
  const studies = DAYS.map(day => buildStudy(scene, day, STUDY_HOURS));
  const stride = studies[0].weights.length;
  const weights = new Float64Array(stride * studies.length);
  const hits = scene.candidates.map(() => []);
  const average = scene.candidates.map(() => 0);
  for (const [t, s] of studies.entries()) {
    const offset = t * stride;
    const rows = siteFeatures(scene, DAYS[t], s);
    for (let j = 0; j < stride; j++) weights[offset + j] = s.weights[j] / s.total;
    for (let i = 0; i < rows.length; i++) {
      average[i] += predict(rows[i]) / studies.length;
      for (const idx of s.hits[i]) hits[i].push(offset + idx);
    }
  }
  const joint = { weights, hits, total: studies.length };
  return solvePool(joint, BUDGET, [], shortlistFor(average, BUDGET), SWAP_LIMIT).ids;
}

const keys = ['baselinePct', 'fixedJunePP', 'fixedFourDatesPP', 'dailyHybridPP', 'dailyGreedyPP'];
function summary(rows) {
  const averages = Object.fromEntries(keys.map(key =>
    [key, rows.reduce((total, r) => total + r[key], 0) / rows.length]));
  return {
    days: rows.length, ...averages,
    wins: rows.filter(r => r.marginPP > 1e-8).length,
    ties: rows.filter(r => Math.abs(r.marginPP) <= 1e-8).length,
    losses: rows.filter(r => r.marginPP < -1e-8).length,
  };
}

function sweep({ id, name }) {
  const scene = district(id);
  const june = optimize(scene, 172, buildStudy(scene, 172, STUDY_HOURS), BUDGET).ids;
  const balanced = fourDatePlan(scene);
  const rows = [];
  for (let day = 1; day <= 365; day++) {
    const s = buildStudy(scene, day, STUDY_HOURS);
    const gain = ids => 100 * (evaluate(s, ids).coverage - s.baseline);
    const hybridIds = optimize(scene, day, s, BUDGET).ids;
    const greedyIds = greedy(s, BUDGET);
    const dailyHybridPP = gain(hybridIds), dailyGreedyPP = gain(greedyIds);
    rows.push({
      day, month: new Date(Date.UTC(2025, 0, day)).getUTCMonth() + 1,
      baselinePct: s.baseline * 100, fixedJunePP: gain(june),
      fixedFourDatesPP: gain(balanced), dailyHybridPP, dailyGreedyPP,
      marginPP: dailyHybridPP - dailyGreedyPP, hybridIds, greedyIds,
    });
  }
  const worst = rows.reduce((a, b) => a.marginPP < b.marginPP ? a : b);
  return {
    id, name, june, balanced, annual: summary(rows),
    monthly: Array.from({ length: 12 }, (_, i) =>
      ({ month: i + 1, ...summary(rows.filter(r => r.month === i + 1)) })),
    worst, winterSolstice: rows[354],
  };
}

const results = {
  planDays: DAYS, budget: BUDGET, solarHours: STUDY_HOURS,
  note: 'All gains in percentage points. Wins, ties and losses compare daily hybrid to daily greedy.',
  districts: DISTRICTS.map(sweep),
};
const json = JSON.stringify(results, (_, v) => typeof v === 'number' ? +v.toFixed(8) : v, 2) + '\n';
const file = new URL('./seasonality.json', import.meta.url);
if (process.argv.includes('--check')) {
  assert.deepEqual(JSON.parse(json), JSON.parse(readFileSync(file, 'utf8')));
} else writeFileSync(file, json);
console.table(results.districts.map(d => ({ district: d.name, ...d.annual,
  worstDay: d.worst.day, worstMarginPP: d.worst.marginPP })));
