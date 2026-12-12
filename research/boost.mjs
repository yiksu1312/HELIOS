/** Deterministic least-squares gradient boosting, with quantile histograms. */
function quantize(rows, bins) {
  return rows[0].map((_, feature) => {
    const ordered = rows.map(row => row[feature]).sort((a, b) => a - b);
    const cuts = [];
    for (let i = 1; i < bins; i++) {
      const index = Math.floor(i * ordered.length / bins);
      const cut = ordered[index];
      if (cut < ordered[ordered.length - 1] && cut !== cuts.at(-1)) cuts.push(cut);
    }
    const code = Uint16Array.from(rows, row => {
      let lo = 0, hi = cuts.length;
      while (lo < hi) {
        const mid = (hi + lo) >>> 1;
        if (row[feature] <= cuts[mid]) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    });
    return { cuts, code };
  });
}

/**
 * Squared error falls by sum(yL)²/nL + sum(yR)²/nR - sum(y)²/n.
 * Optimize this gain on the current residuals, then shrink each prediction.
 * The caller supplies only training rows, including for quantile boundaries.
 */
export function train(rows, targets, config) {
  const { treeCount, depth, eta, minLeaf, bins } = config;
  if (targets.length !== rows.length || !rows.length) throw new Error('Bad training data');
  const columns = quantize(rows, bins);
  const bias = targets.reduce((a, b) => a + b, 0) / targets.length;
  const residual = Float64Array.from(targets, y => y - bias);
  const indices = [...targets.keys()];
  const histogram = new Float64Array(bins);
  const sizes = new Int32Array(bins);
  const trees = [];
  function grow(group, level) {
    let sum = 0;
    const n = group.length;
    for (const idx of group) sum += residual[idx];
    const leaf = () => {
      const update = eta * sum / n;
      for (const idx of group) residual[idx] -= update;
      return update;
    };
    if (level === depth || n < minLeaf * 2) return leaf();
    let best = sum * sum / n, col = -1, threshold = -1;
    for (let f = 0; f < columns.length; f++) {
      const { code, cuts } = columns[f];
      histogram.fill(0);
      sizes.fill(0);
      for (const idx of group) {
        histogram[code[idx]] += residual[idx];
        sizes[code[idx]]++;
      }
      let leftSum = 0, left = 0;
      for (let split = 0; split < cuts.length; split++) {
        left += sizes[split];
        leftSum += histogram[split];
        if (left < minLeaf || n - left < minLeaf) continue;
        const rightSum = sum - leftSum;
        const fit = leftSum * leftSum / left + rightSum * rightSum / (n - left);
        if (fit > best + 1e-17) {
          best = fit;
          col = f;
          threshold = split;
        }
      }
    }
    if (col === -1) return leaf();
    const left = [], right = [];
    const { code, cuts } = columns[col];
    for (const idx of group) (code[idx] <= threshold ? left : right).push(idx);
    return [col, cuts[threshold], grow(left, level + 1), grow(right, level + 1)];
  }
  for (let round = 0; round < treeCount; round++) trees.push(grow(indices, 0));
  return { bias, trees };
}
