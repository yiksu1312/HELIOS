/**
 * HELIOS direct-beam geometry. Coordinates in metres: +x east, +y up, +z south.
 * Hour values are local apparent solar time, independent of civil time zones.
 */
const RAD = Math.PI / 180;
const SIN_LAT = Math.sin(33.64 * RAD), COS_LAT = Math.cos(33.64 * RAD);
const HORIZON = 1e-9;
const EPS = 1e-10;

/** Unit direction from the ground towards the sun. Angles in degrees. */
export function sun(day, hour) {
  if (!Number.isInteger(day) || day < 1 || day > 365 ||
      !Number.isFinite(hour) || hour < 0 || hour > 24) {
    throw new RangeError('Expected day of year 1–365 and solar hour 0–24');
  }
  // NOAA GML, General Solar Position Calculations, fractional-year approximation.
  const g = 2 * Math.PI / 365 * (day - 1 + (hour - 12) / 24);
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g)
            - 0.006758 * Math.cos(2*g) + 0.000907 * Math.sin(2*g)
            - 0.002697 * Math.cos(3*g) + 0.001480 * Math.sin(3*g);
  const ha = (hour - 12) * 15 * RAD;
  const c = Math.cos(dec) * Math.cos(ha), s = Math.sin(dec);
  const x = -Math.cos(dec) * Math.sin(ha);
  const y = SIN_LAT * s + COS_LAT * c;
  const z = SIN_LAT * c - COS_LAT * s;
  return {
    x, y, z,
    altitude: Math.asin(y) / RAD,
    azimuth: (Math.atan2(x, -z) / RAD + 360) % 360
  };
}

// A projected box is its footprint swept by the roof displacement. Its only
// separating axes are east, south and the normal to that displacement.
function projectBox(b, s) {
  const dx = -b.h * s.x / s.y, dz = -b.h * s.z / s.y;
  return {
    x: b.x + dx/2, z: b.z + dz/2,
    ex: (b.w + Math.abs(dx))/2 + EPS, ez: (b.d + Math.abs(dz))/2 + EPS,
    limit: (b.w * Math.abs(s.z) + b.d * Math.abs(s.x))/2 + EPS
  };
}

// A sphere casts an ellipse. The along-sun semiaxis is r/s.y, the other is r.
function projectCrown(t, s) {
  const a = s.x / s.y, b = s.z / s.y;
  return {
    x: t.x - t.y * a, z: t.z - t.y * b,
    ex: t.r * Math.sqrt(1 + a*a) + EPS, ez: t.r * Math.sqrt(1 + b*b) + EPS,
    r2: t.r * t.r + EPS
  };
}

function containsBox(p, s, x, z) {
  const dx = x - p.x, dz = z - p.z;
  return Math.abs(dx) <= p.ex && Math.abs(dz) <= p.ez &&
    Math.abs(dx * s.z - dz * s.x) <= p.limit;
}

function containsCrown(p, s, x, z) {
  const dx = x - p.x, dz = z - p.z;
  if (Math.abs(dx) > p.ex || Math.abs(dz) > p.ez) return false;
  // Squared length perpendicular to the sun ray, without subtracting
  // two nearly equal squared lengths at low sun angles.
  const cross = dx * s.z - dz * s.x;
  return cross*cross + s.y*s.y * (dx*dx + dz*dz) <= p.r2;
}

/** Query a ground point. Night has no incident direct light to intercept. */
export function isShaded(scene, day, hour, ids, x, z) {
  const s = sun(day, hour);
  if (s.y <= HORIZON) return false;
  for (const b of scene.buildings ?? []) if (containsBox(projectBox(b, s), s, x, z)) return true;
  for (const t of scene.trees ?? []) if (containsCrown(projectCrown(t, s), s, x, z)) return true;
  for (const id of ids ?? []) if (containsCrown(projectCrown(scene.candidates[id], s), s, x, z)) return true;
  return false;
}

function lowerBound(xs, target) {
  let lo = 0, hi = xs.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (xs[m] < target) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * Index ground samples in one dimension to avoid testing every object against
 * every sample. The return order is always time-major, then original sample ID.
 * Each candidate stores only its incremental hits relative to existing shade.
 */
export function buildStudy(scene, day, hours) {
  const { buildings = [], trees = [], candidates = [], samples = [] } = scene;
  const times = Array.from(hours);
  const n = samples.length;
  const base = new Uint8Array(n * times.length);
  const weights = new Float64Array(base.length);
  const hits = candidates.map(() => []);
  const order = Array.from({length: n}, (_, i) => i).sort((a, b) => samples[a].x - samples[b].x);
  const xs = Float64Array.from(order, i => samples[i].x);
  const zs = Float64Array.from(order, i => samples[i].z);
  const demand = Float64Array.from(samples, p => p.weight ?? 1);
  if (demand.some(w => !Number.isFinite(w) || w < 0)) {
    throw new RangeError('Pedestrian weights must be finite and nonnegative');
  }
  let total = 0, shaded = 0;
  for (let k = 0; k < times.length; k++) {
    const s = sun(day, times[k]);
    if (s.y <= HORIZON) continue;
    const offset = k * n;
    weights.set(demand, offset);
    for (const b of buildings) {
      const p = projectBox(b, s);
      for (let j = lowerBound(xs, p.x - p.ex); j < n && xs[j] <= p.x + p.ex; j++) {
        if (containsBox(p, s, xs[j], zs[j])) base[offset + order[j]] = 1;
      }
    }
    for (let i = 0; i < trees.length + candidates.length; i++) {
      const id = i - trees.length;
      const p = projectCrown(id < 0 ? trees[i] : candidates[id], s);
      for (let j = lowerBound(xs, p.x - p.ex); j < n && xs[j] <= p.x + p.ex; j++) {
        const index = offset + order[j];
        if (base[index] || !containsCrown(p, s, xs[j], zs[j])) continue;
        if (id < 0) base[index] = 1;
        else hits[id].push(index);
      }
    }
    for (let j = offset; j < offset + n; j++) {
      total += weights[j];
      if (base[j]) shaded += weights[j];
    }
  }
  return {
    day, hours: times, sampleCount: n, base, weights, total,
    baseline: total > 0 ? shaded / total : 0,
    hits: hits.map(a => Uint32Array.from(a).sort())
  };
}

/** Union prevents double counting, even if IDs are repeated or crowns overlap. */
export function evaluate(study, ids = []) {
  const { base, hits, weights, total, baseline } = study;
  const mask = base.slice();
  for (const id of ids) {
    if (!Number.isInteger(id) || id < 0 || id >= hits.length) throw new RangeError('Unknown planting site');
    const additions = hits[id];
    for (let j = 0; j < additions.length; j++) mask[additions[j]] = 1;
  }
  let shaded = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) shaded += weights[i];
  return { coverage: total > 0 ? shaded / total : 0, baseline, mask };
}

// Convex hull of the box's four ground and four projected roof corners.
function boxOutline(b, s) {
  const points = [];
  for (const x of [b.x - b.w/2, b.x + b.w/2]) {
    for (const z of [b.z - b.d/2, b.z + b.d/2]) {
      points.push([x, z], [x - b.h * s.x / s.y, z - b.h * s.z / s.y]);
    }
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  function chain(vertices) {
    const out = [];
    for (const p of vertices) {
      while (out.length >= 2) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((b[0]-a[0])*(p[1]-a[1]) - (b[1]-a[1])*(p[0]-a[0]) > EPS) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  }
  return chain(points).concat(chain(points.reverse()));
}

const circle = Array.from({length: 64}, (_, i) => [Math.cos(i*Math.PI/32), Math.sin(i*Math.PI/32)]);

/** One convex [x,z][] per object, ordered buildings, existing, then selected.
 * The display uses a 64-sided approximation. Scores use continuous ellipses. */
export function groundShadows(scene, day, hour, ids = []) {
  const s = sun(day, hour);
  if (s.y <= HORIZON) return [];
  const outlines = (scene.buildings ?? []).map(b => boxOutline(b, s));
  const norm = Math.hypot(s.x, s.z);
  const ux = norm ? s.x/norm : 1, uz = norm ? s.z/norm : 0;
  function addCrown(t) {
    const p = projectCrown(t, s);
    outlines.push(circle.map(([a,b]) => [
      p.x + t.r * (ux*a/s.y - uz*b),
      p.z + t.r * (uz*a/s.y + ux*b)
    ]));
  }
  for (const t of scene.trees ?? []) addCrown(t);
  for (const id of ids) addCrown(scene.candidates[id]);
  return outlines;
}
