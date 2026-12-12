# HELIOS · What the model changes

**On 24 unseen simulated districts, 20 trees chosen by the hybrid planner added 11.736 percentage points of weighted pedestrian shade on average.** Planting near the busiest paths added 8.494 points. Full-pool greedy search also added 11.736 points. This project measures where learning helps and where a simpler solver is sufficient.

## Decision and objective

A site is a candidate tree with a fixed position, crown height and radius. A sample is a location on a pedestrian route at a particular solar time. Its weight represents synthetic foot traffic. The score measures the share of weighted samples shaded by at least one object. It says nothing directly about temperature, air quality or human thermal comfort.

Let **B** be the existing shade mask, **Hᵢ** the sample indices newly shaded by planting site **i**, and **wⱼ** the demand weight. The planner chooses a set **S** with at most the allowed number of sites. The improvement in percentage points is

**100 × sum of wⱼ over the union of Hᵢ for i in S / total sample weight.**

The hit lists already exclude **B**. A pedestrian under two overlapping crowns counts once. Single-tree forecasts therefore cannot be added to estimate a portfolio. See [the physics notes](physics.md) for the shadow geometry.

## Learning and search

1. **Simulate labels.** For each training district, evaluate 17 half-hour solar times from 09:00 through 17:00. An individual site's target is its additional share of weighted shade relative to an unchanged district. Below-horizon times carry zero weight.
2. **Summarize context.** Construct 15 features per site without reading its target or candidate hit list. The inputs include pedestrian demand near the trunk, existing shade, distance to the nearest path, crown dimensions and solar geometry. A soft footprint captures five coarse instants at 09:30, 11:30, 13:00, 14:30 and 16:30. It approximates a projected crown, tapering from full to zero weight as squared ray distance ranges from 0.55 to 1.45 times squared crown radius.
3. **Fit a regressor.** Start at mean training gain and fit 48 small regression trees to successive squared-error residuals. Maximum depth is three, the learning rate is 0.13, and each leaf needs at least 20 rows. Split boundaries come from 256-bin training quantiles. The generated model consists of numeric splits and leaves, so inference works locally.
4. **Propose a pool.** Rank predictions and keep the top 40% of sites, rounded up. The pool expands if required to spend the budget. Any user-locked sites take priority. Predictions describe each site relative to the unchanged map.
5. **Resolve overlaps.** Starting with locked sites, choose the site with the greatest exact incremental weighted coverage. After the budget is filled, accept up to eight strictly improving one-for-one exchanges within the pool. Never swap a locked site. Every displayed plan is rescored against the full sample grid.

The optimization is a discrete weighted maximum-coverage problem. Exact marginal scoring does not guarantee global optimality. [Independent validation](validation.md) investigates the default case separately.

## Experimental design

| Split | Districts | Sites | Construction |
|---|---:|---:|---|
| Training | 96 | 8,903 | Seeds 1000–1095 |
| Held out | 24 | 2,200 | Seeds 9000–9023 |
| Interactive demos | 3 | 282 across the three original maps | Seeds 142, 206 and 315 |

Whole districts stay together. Each training and held-out district uses one of days 80, 172, 266 and 355. Seeds balance the three neighborhood types and the four dates. A seeded transformation reflects, transposes and rescales the geometry. Horizontal scales vary from 0.92 to 1.08 and height scales from 0.85 to 1.15. The three demo layouts remain unmodified and excluded from model fitting.

Training and test sets share a synthetic street generator and solar model. This tests generalization to unfamiliar layouts from the same family. A real city would need geographically separate measurements, surveyed geometry, seasonal foliage, calibrated demand and sensitivity to construction constraints.

## Held-out results

Every row uses the same 20-tree budget. Gains are percentage points above each district's unchanged baseline, averaged equally across districts. The mean baseline was 36.508%.

| Placement rule | Gain (pp) |
|---|---:|
| Uniform sampling without replacement, 100 seeded draws per district | 5.314 |
| Highest nearby demand inside one crown radius | 8.494 |
| Demand shortlist, then marginal search and swaps | 10.812 |
| Highest learned forecasts without overlap correction | 11.647 |
| Five-time soft footprint shortlist, then search and swaps | 11.7356 |
| Learned shortlist, then search and swaps | 11.7359 |
| Full-pool greedy, no learned ranking | 11.7359 |
| Full-pool greedy with swaps | 11.7359 |

The learned regressor reduced site-weighted mean absolute error from **0.02435 pp** for the five-time approximation to **0.02039 pp**, a **16.3% reduction**. Root mean square error was 0.03046 pp. It improved district-level MAE on 20 of 24 maps. Both the learned and the five-time pools retained every top-20 standalone site on this split. The demand pool retained 72.29% on average.

**Interpretation.** Better-calibrated forecasts are useful for showing the potential value of an individual site. The learned ranking produced almost no additional plan-level gain over the coarse physics shortlist in this experiment. Much of the advantage over random planting comes from solar geometry and correcting for overlap. A production deployment at this scale should retain the full-greedy control.

## Plant once, test for a year

A tree stays where it was planted. A separate [365-day experiment](../research/seasonality.json) compares permanent planting choices across all three demos. One plan targets June 21 alone. Another gives each of four representative dates one quarter of the objective, averaging per-date forecasts before shortlisting and jointly scoring their exact sample unions. Each fixed plan is then scored on every calendar day, with equal daily weight. The daily planner column permits relocation every day and serves only as an adaptive comparison.

| District | Fixed June plan | Fixed four-date plan | Annual gain from balancing dates | Replanned daily |
|---|---:|---:|---:|---:|
| Campus Core | +8.261 pp | +8.798 pp | +0.537 pp | +11.377 pp |
| Market Square | +7.334 pp | +8.527 pp | +1.193 pp | +10.614 pp |
| Garden Walk | +9.196 pp | +10.367 pp | +1.171 pp | +11.413 pp |

The four-date result is a research comparison. The interactive optimizer targets the selected day. The 1,095 map-days are repeated observations of just three layouts.

### A reproducible loss

Across the 1,095 map-days, the daily learned planner beat full-pool greedy 13 times, tied 954 times and lost 128 times using a tolerance of 10⁻⁸ pp. The largest deficit was 0.0972 pp on January 7 in Garden Walk. Wins are possible because the learned planner also performs swaps.

Try **Garden Walk, December 21, 20 trees**. The model ranked zero-based site 78 at position 39, one spot below the 38-site cutoff. It forecast 0.335 pp of standalone shade, whereas the full simulator measured 0.548 pp. In the learned plan, replace site 7 at (−38.6, −64.0) with site 78 at (−64.0, 38.6). Gain rises from **12.5107 to 12.5861 pp**. This is an example of pruning a useful candidate, even though shortlist recall was perfect on the smaller held-out split.

## Performance and reproducibility

A sample Node 24.12.0 run on Windows x64 used 20 warm-ups and 100 trials per stage. Campus Core on day 172 took 2.20 ms median to prepare the full study. With that study cached, the hybrid planner took 2.12 ms and full greedy took 0.32 ms. Evaluating the ensemble on prepared feature rows took 0.063 ms. These are local CPU timings, exclusive of rendering. Re-run the profiler on the target device.

The current app precomputes hit lists for every site to support instant manual editing and comparison. Shortlisting reduces the search pool, but it cannot avoid that initial simulation cost. At this scale full greedy is faster.

Run from the repository root with Node 24. All tasks use built-in modules only.

~~~sh
node research/train.mjs
node --test test/optimizer.test.mjs
node research/seasonality.mjs --check
node research/profile.mjs
~~~

The trainer rebuilds [the model](../dist/model.mjs) and [the full benchmark](../research/benchmark.json). Re-run the seasonal study without the check flag to regenerate its monthly tables and exact fixed planting IDs. The tests replay all held-out districts, guard against per-site label leakage, and exercise budgets, locks, overlaps, zero daylight, deterministic training and a case where swaps improve greedy selection.

