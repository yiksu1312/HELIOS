# What does the HELIOS score actually verify?

The unedited Campus Core plan raises modeled pedestrian shade from **16.18% to 29.23%**. Full-pool greedy finds the same 20 sites. A separate search certifies the result for this discrete example. A finer simulation estimates a similar improvement, although it gives lower absolute shade percentages.

## Reproduce the audit

Run either command from the project root with Node.js. The audit uses the included model and built-in Node modules. It makes no network requests.

```sh
node research/audit.mjs --check
node research/audit.mjs
```

The first command compares the computed results with [the recorded run](../research/audit.json). The second replaces that file. The report stores fractions between zero and one and zero-based site IDs. This document reports percent coverage and percentage-point (pp) changes rounded independently from the raw scores.

## How well did the planner select sites?

The audit fixes the synthetic street layout at seed 142, day 172, and latitude 33.64° N. Each of 1,152 sidewalk samples has a demand weight. The app scores 17 equally weighted local solar times from 09:00 through 17:00, inclusive. The score is the share of weighted sample-time pairs in direct-beam shade. Buildings, existing crowns and new crowns can overlap. Each pair counts at most once.

| Plan on the app grid | New trees | Weighted shade | Gain over existing |
|---|---:|---:|---:|
| Existing district | 0 | 16.18% | — |
| Random, mean of 1,000 plans | 20 | 23.07% | +6.89 pp |
| Random, best observed plan | 20 | 25.92% | +9.74 pp |
| Greedy across all 99 sites | 20 | 29.23% | +13.05 pp |
| Learned shortlist with geometric selection | 20 | 29.23% | +13.05 pp |
| Branch-and-bound optimum | 20 | 29.23% | +13.05 pp |

The random baseline uses partial Fisher–Yates shuffles with seed 671482. Each plan draws 20 distinct sites uniformly from all 99. The empirical 5th and 95th percentiles were 21.82% and 24.43%. None of these 1,000 draws reached the planner score. This comparison measures the value of targeted placement in this scene. **The learned model did not outperform full-pool greedy here.** The [optimizer evaluation](optimization.md) covers other districts.

### Why the optimum is checkable

For any partial plan with `k` slots open, compute how much each remaining site could add on its own. The sum of the largest `k` such gains bounds the additional coverage from above because any overlap can only reduce it. At the root, this loose ceiling was 29.47% total coverage.

The [audit script](../research/audit.mjs) starts with the feasible greedy score, then branches on including or excluding each site in descending order of standalone gain. It prunes a branch when the budget cannot be filled or when either the standalone or the current marginal bound cannot improve the incumbent by more than 1e−12 in fractional coverage. After 33 search nodes, the best feasible plan matched the app score to that tolerance. The certificate applies only to these 99 candidates, weights, geometric masks, times, tree sizes, and budget. Runtime can grow exponentially on different inputs.

## Does the score depend on the grid or tree size?

A second implementation casts rays from the ground toward the sun. It intersects box slabs and tests the shortest distance from the ray to each crown center. It shares the app's solar direction and scene geometry but uses none of the projection or hit-list code for occlusion. Both the existing and planted masks agreed with the app at all 19,584 original sample-time pairs.

The following checks fix the original 20 chosen sites throughout. Each 2 m path cell is split into four equal-weight 0.5 m cells. The finer time grid samples the midpoints of 96 consecutive five-minute intervals from 09:00 to 17:00. Radius adjustments apply only to new crowns and keep center heights fixed.

| Ray-cast case | Sample-time pairs | Existing | With plan | Gain |
|---|---:|---:|---:|---:|
| Original 2 m grid, 17 times | 19,584 | 16.18% | 29.23% | +13.05 pp |
| 0.5 m grid, 17 times | 78,336 | 16.24% | 29.31% | +13.07 pp |
| 0.5 m grid, 96 times | 442,368 | 15.03% | 27.95% | +12.91 pp |
| Finer grid, 20% smaller radii | 442,368 | 15.03% | 24.81% | +9.77 pp |
| Finer grid, 20% larger radii | 442,368 | 15.03% | 30.86% | +15.83 pp |

The finer time grid reduces the influence of the window endpoints. Compared with the app grid, absolute shade with the plan falls by 1.28 pp, while the estimated gain changes by only 0.13 pp. Crown-size assumptions move the estimated gain by roughly 3 pp in either direction. These scenarios quantify sensitivity to individual modeling choices. They provide no statistical confidence intervals.

## Limits of interpretation

This benchmark tests the software against synthetic inputs. Demand weights are assumptions. The geometry uses opaque spherical crowns and rectangular buildings. Weather, partial canopy transmission, tree survival, soils, utilities, access restrictions, thermal comfort and ambient temperature are outside its scope. Real planting decisions would require measured geometry and foot traffic, species-specific growth models, field observations and site feasibility review.
