import test from 'node:test';
import assert from 'node:assert/strict';
import { sun, groundShadows, isShaded, buildStudy, evaluate } from '../dist/physics.mjs';

function near(actual, expected, maxError = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= maxError, actual + ' vs ' + expected);
}

// Independent 3D oracle. Intersect a ground-to-sun ray with a box via
// interval clipping and with a sphere via the closest point on the ray.
function rayHitsBox(x, z, s, b) {
  let start = 0, end = b.h / s.y;
  for (const [d, v, span] of [[b.x - x, s.x, b.w], [b.z - z, s.z, b.d]]) {
    if (Math.abs(v) < 1e-12) {
      if (Math.abs(d) > span/2) return false;
      continue;
    }
    const a = (d - span/2) / v, c = (d + span/2) / v;
    start = Math.max(start, Math.min(a,c));
    end = Math.min(end, Math.max(a,c));
    if (end < start) return false;
  }
  return true;
}

function rayDistance(x, z, s, tree) {
  const d = Math.max(0, (tree.x - x) * s.x + tree.y * s.y + (tree.z - z) * s.z);
  return Math.hypot(tree.x - x - d*s.x, tree.y - d*s.y, tree.z - z - d*s.z);
}

function polygonArea(poly) {
  return poly.reduce((area, p, i) => {
    const q = poly[(i+1) % poly.length];
    return area + (p[0]*q[1] - p[1]*q[0])/2;
  }, 0);
}

function inside(poly, x, z) {
  return poly.every(([a,b], i) => {
    const [c,d] = poly[(i+1) % poly.length];
    return (c-a)*(z-b) - (d-b)*(x-a) >= -1e-7;
  });
}

function random(seed) {
  let state = seed;
  return () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32;
}

test('solar noon, east/west sign, yearly sweep and degree units at 33.64° N', () => {
  // At solar noon elevation is 90° minus the absolute latitude-declination gap.
  near(sun(172, 12).altitude, 90 - (33.64 - 23.44), 0.05);
  near(sun(355, 12).altitude, 90 - (33.64 + 23.44), 0.05);
  near(sun(80, 12).altitude, 90 - 33.64, 0.15);
  assert.ok(sun(172, 6).azimuth < 90 && sun(172, 18).azimuth > 270);
  for (let day = 1; day <= 365; day++) {
    near(sun(day, 12).azimuth, 180);
    assert.ok(sun(day, 9.5).x > 0 && sun(day, 14.5).x < 0);
    for (const hour of [0, 7.5, 12, 16, 19, 24]) {
      const s = sun(day, hour);
      near(Math.hypot(s.x, s.y, s.z), 1, 1e-12);
      near(s.y, Math.sin(s.altitude * Math.PI/180));
      const az = s.azimuth * Math.PI/180;
      near(s.x, Math.sin(az) * Math.cos(s.altitude * Math.PI/180));
      near(s.z, -Math.cos(az) * Math.cos(s.altitude * Math.PI/180));
    }
  }
  assert.throws(() => sun(0, 12), RangeError);
  assert.throws(() => sun(366, 12), RangeError);
  assert.throws(() => sun(172, NaN), RangeError);
});

test('overlap, repeat selections, demand weights and independent plan masks', () => {
  const scene = {
    buildings: [{x: 0, z: 0, w: 4, d: 4, h: 3}],
    trees: [{x: 10, z: 0, y: 5, r: 2}],
    candidates: [
      {x: 0, z: 0, y: 5, r: 2},
      {x: 20, z: 0, y: 5, r: 2},
      {x: 20.5, z: 0, y: 5, r: 2}
    ],
    samples: [
      {x: 20, z: 0, weight: 6}, {x: 0, z: 0, weight: 2},
      {x: 100, z: 100}, {x: 10, z: 0}, {x: 20, z: 0, weight: 0}
    ]
  };
  const study = buildStudy(scene, 172, [12]);
  assert.equal(study.total, 10);
  assert.deepEqual(study.base, Uint8Array.of(0, 1, 0, 1, 0));
  assert.deepEqual(study.hits[0], new Uint32Array());
  assert.deepEqual(study.hits[1], Uint32Array.of(0,4));
  assert.deepEqual(study.hits[2], Uint32Array.of(0,4));
  const result = evaluate(study, [0, 1, 1, 2]);
  near(result.baseline, 0.3);
  near(result.coverage, 0.9);
  assert.deepEqual(result.mask, Uint8Array.of(1,1,0,1,1));
  result.mask.fill(1);
  near(evaluate(study, []).coverage, 0.3);
  near(evaluate(study, new Set([1, 2])).coverage, 0.9);
  assert.throws(() => evaluate(study, [3]), RangeError);
  assert.throws(() => evaluate(study, [-1]), RangeError);
});

test('night and zero demand do not inflate shade', () => {
  const scene = {
    buildings: [{x: 0, z: 0, h: 3, w: 5, d: 5}],
    samples: [{x: 0, z: 0}, {x: 1000, z: 0}]
  };
  const study = buildStudy(scene, 355, [6, 12, 18]);
  assert.deepEqual(study.weights, Float64Array.of(0,0,1,1,0,0));
  assert.deepEqual(study.base, Uint8Array.of(0,0,1,0,0,0));
  near(evaluate(study).coverage, 0.5);
  for (const hour of [0, 6, 18, 23]) {
    assert.equal(isShaded(scene, 355, hour, [], 0, 0), false);
    assert.deepEqual(groundShadows(scene, 355, hour), []);
  }
  for (const empty of [buildStudy(scene, 355, [0]), buildStudy({}, 355, [12]),
    buildStudy(scene, 355, []), buildStudy({samples: [{x:0, z:0, weight:0}]}, 355, [12])]) {
    assert.equal(empty.total, 0);
    assert.equal(evaluate(empty).coverage, 0);
    assert.equal(evaluate(empty).baseline, 0);
  }
  assert.throws(() => buildStudy({samples: [{x: 0, z: 0, weight: -1}]}, 355, [12]), RangeError);
});

test('at noon the box shadow extends due north by h / tan(elevation), inclusive of edges', () => {
  const b = {x: 5, z: 3, w: 10, d: 6, h: 12};
  const scene = {buildings: [b]};
  const edge = -b.h / Math.tan(sun(355, 12).altitude * Math.PI/180);
  assert.ok(isShaded(scene, 355, 12, [], 5, edge));
  assert.ok(!isShaded(scene, 355, 12, [], 5, edge - 0.001));
  assert.ok(!isShaded(scene, 355, 12, [], 10.001, 3));
  const [outline] = groundShadows(scene, 355, 12);
  assert.equal(outline.length, 4);
  near(polygonArea(outline), b.w * (b.d - edge));
  const scene2 = {trees: [{x: 1, z: 3, y: 5, r: 3}]};
  const s = sun(355, 12);
  assert.ok(isShaded(scene2, 355, 12, [], 4, 3 - 5 * s.z/s.y));
  assert.ok(!isShaded(scene2, 355, 12, [], 4.001, 3 - 5 * s.z/s.y));
});

test('time-major mask and point query match independent 3D ray intersections', () => {
  const rand = random(871);
  const xy = () => ({x: rand()*80 - 40, z: rand()*80 - 40});
  const tree = () => ({...xy(), r: 2 + rand()*3, y: 5 + rand()*5});
  const scene = {
    buildings: Array.from({length: 11}, () => ({
      ...xy(), w: 3 + rand()*7, d: 2 + rand()*9, h: 3 + rand()*20
    })),
    trees: Array.from({length: 16}, tree),
    candidates: Array.from({length: 18}, tree),
    samples: Array.from({length: 500}, () => ({...xy(), weight: rand()*5}))
  };
  const ids = [0, 1, 2, 5, 9, 11, 16, 17];
  const times = [6, 7.25, 8, 9.5, 11, 12, 13.25, 15, 17, 17.5, 18];
  for (const day of [20, 80, 172, 265, 355]) {
    const study = buildStudy(scene, day, times);
    const plan = evaluate(study, ids);
    const expectedHits = scene.candidates.map(() => []);
    let total = 0, shaded = 0;
    times.forEach((hour, t) => {
      const s = sun(day, hour);
      scene.samples.forEach(({x,z,weight}, j) => {
        const index = t * scene.samples.length + j;
        const base = s.y > 0 && (scene.buildings.some(b => rayHitsBox(x,z,s,b)) ||
          scene.trees.some(tree => rayDistance(x,z,s,tree) <= tree.r));
        let hit = base;
        if (s.y > 0 && !base) {
          scene.candidates.forEach((tree, id) => {
            if (rayDistance(x,z,s,tree) > tree.r) return;
            expectedHits[id].push(index);
            if (ids.includes(id)) hit = true;
          });
        }
        if (s.y > 0) total += weight;
        if (hit) shaded += weight;
        assert.equal(study.base[index], Number(base));
        assert.equal(plan.mask[index], Number(hit));
        assert.equal(isShaded(scene, day, hour, ids, x, z), hit);
      });
    });
    near(shaded/total, plan.coverage, 1e-12);
    assert.deepEqual(study.hits, expectedHits.map(list => Uint32Array.from(list)));
  }
});

test('convex display silhouettes respect analytic ray and area bounds', () => {
  const b = {x: 0, z: 0, w: 12, d: 9, h: 18};
  const t = {x: 3, z: 2, r: 4, y: 6};
  const scene = {buildings:[b], trees:[t], candidates:[{...t, x:30}]};
  const rand = random(104);
  for (const [day,hour] of [[172,6],[172,12],[172,17.5],[80,9.5],[355,7.5],[355,16.5]]) {
    const s = sun(day,hour);
    const [box, crown, added] = groundShadows(scene, day, hour, [0]);
    const area = b.w*b.d + b.h * (b.d*Math.abs(s.x) + b.w*Math.abs(s.z))/s.y;
    near(polygonArea(box), area, 1e-7);
    const ratio = polygonArea(crown) / (Math.PI*t.r*t.r/s.y);
    assert.ok(ratio <= 1 && ratio > 0.998);
    for (const [x,z] of crown) near(rayDistance(x,z,s,t), t.r, 1e-8);
    for (const [x,z] of added) near(rayDistance(x,z,s,scene.candidates[0]), t.r, 1e-8);
    for (let i = 0; i < 500; i++) {
      const x = rand()*80 - 40, z = rand()*80 - 40;
      assert.equal(inside(box, x,z), rayHitsBox(x,z,s,b));
      const d = rayDistance(x,z,s,t);
      if (inside(crown,x,z)) assert.ok(d <= t.r + 1e-7);
      else assert.ok(d >= t.r * Math.cos(Math.PI/crown.length) - 1e-7);
    }
  }
});
