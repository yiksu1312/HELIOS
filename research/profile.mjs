// Illustrative Node timings only. Excludes asset loading, UI and rendering.
import { performance } from 'node:perf_hooks';
import { district, STUDY_HOURS } from '../dist/district.mjs';
import { buildStudy, evaluate } from '../dist/physics.mjs';
import { greedy, optimize, predict, siteFeatures, solvePool, SWAP_LIMIT } from '../dist/optimizer.mjs';

const scene = district(142);
const day = 172;
const study = buildStudy(scene, day, STUDY_HOURS);
const features = siteFeatures(scene, day, study);
const plan = optimize(scene, day, study, 20);
const runs = 100;
const actions = {
  'Build all hit lists': () => buildStudy(scene, day, STUDY_HOURS),
  'Coarse site features': () => siteFeatures(scene, day, study),
  'Evaluate ensemble on prepared rows': () => features.map(row => predict(row)),
  'Greedy alone, all sites': () => greedy(study, 20),
  'Search only, learned shortlist': () => solvePool(study, 20, [], plan.shortlist, SWAP_LIMIT),
  'Hybrid total, hits cached': () => optimize(scene, day, study, 20),
  'Score selected plan': () => evaluate(study, plan.ids),
};
const table = Object.entries(actions).map(([stage, operation]) => {
  for (let i = 0; i < 20; i++) operation();
  const times = Array.from({ length: runs }, () => {
    const start = performance.now();
    operation();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return { stage, medianMs: times[49].toFixed(3), p95Ms: times[94].toFixed(3) };
});
console.log(process.version, process.platform, process.arch, '· 20 warm-ups, 100 trials per stage');
console.table(table);
