<p align="center">
  <img src="docs/media/cover.jpg" width="100%" alt="HELIOS. Where should we plant 20 trees? A three-dimensional street scene with modeled shadows and highlighted pedestrian routes.">
</p>

<p align="center">
  <a href="#try-it"><strong>Run the lab</strong></a> &nbsp; · &nbsp;
  <a href="#watch-the-demos"><strong>Demo films</strong></a> &nbsp; · &nbsp;
  <a href="#does-the-model-help"><strong>Results</strong></a> &nbsp; · &nbsp;
  <a href="docs/validation.md"><strong>Independent audit</strong></a>
</p>

# HELIOS · Urban Shade Lab

Where would you spend a 20-tree budget if the goal were to shade people on their daily walk?

HELIOS lets you plant trees, change building heights and watch shadows move across a 3D district. Compare your design with a learned planner and see exactly how much new pedestrian shade each plan delivers. The demo uses **synthetic neighborhoods at Irvine’s latitude**. All computation stays in the browser.

**Campus Core, June 21.** Existing trees and buildings shade 16.18% of weighted pedestrian samples. A 20-tree plan reaches **29.23%**. An independent search verified that score is optimal for the 99 candidate locations on this sampling grid.

<p align="center">
  <a href="docs/media/sun-study.mp4"><img src="docs/media/preview.webp" width="100%" alt="Animated recording of changing sunlight, street exposure and projected building shadows in HELIOS"></a>
</p>

## Try it

**No installation.** Download [HELIOS.html](HELIOS.html) using GitHub’s **Download raw file** control. Open the saved file in a modern desktop browser. No account, API key, CDN or network connection is needed.

**From source.** With Node.js 22 or later, run the following from the repository root and open the printed address. The default is [localhost:4173](http://127.0.0.1:4173). If that port is busy, the server chooses an available one.

```sh
node scripts/serve.mjs
```

| Try this | What to look for |
| --- | --- |
| Change the time or press Play | Teal marks shaded sidewalks. Amber to red marks exposed sidewalks with increasing foot traffic. The daily score stays fixed as the clock moves. |
| Choose **Challenge AI** | Both sides get 20 trees. Place them at the plus signs and remove them by selecting a ringed crown. |
| Choose **Buildings** | Move a building or adjust its height. Both plans get the same updated baseline. |
| Open **Compare** | Rotate two synchronized views and check whether both plans use the same budget. |
| Open **Model** | Inspect the benchmark, then load a case in which one swap beats the model. |
| Choose **Export** | Save a side-by-side PNG, time-series CSV or reloadable JSON. Importing a plan recomputes its scores. |

Drag to orbit, Shift-drag to pan and scroll to zoom. On touch screens, drag with one finger and pan or pinch with two. On narrow screens, expand the district panel to reach the challenge controls.

## Watch the demos

Three silent screen recordings from the working application. Open the links to view or download the MP4 files.

| [Sun study](docs/media/sun-study.mp4) | [Plant and compare](docs/media/plant-and-compare.mp4) | [One-tree counterexample](docs/media/one-tree-swap.mp4) |
| :---: | :---: | :---: |
| [![Solar exposure in the 3D district](docs/media/sun.jpg)](docs/media/sun-study.mp4) | [![Two competing tree plans](docs/media/plans.jpg)](docs/media/plant-and-compare.mp4) | [![The overlooked site in Garden Walk](docs/media/swap.jpg)](docs/media/one-tree-swap.mp4) |
| Follow moving shadows · 20 s | Spend the budget · 20 s | Find the missed site · 20 s |

## Does the model help?

**At individual sites, yes. At the scale of these plans, full greedy search is faster and matched the learned solver’s mean gain.** The experiment separates forecasting accuracy from the quality of the final decision.

<img src="docs/media/benchmark.svg" width="100%" alt="Mean gains in percentage points. Random 5.314, demand only 8.494, full greedy 11.736 and learned shortlist plus search 11.736.">

- **Training** used 8,903 sites in 96 synthetic districts. A 48-tree gradient-boosted regressor predicts each candidate's standalone shade gain using 15 features.
- **Testing** held out entire districts, covering 2,200 sites across 24 layouts. Mean absolute error fell from 0.02435 to 0.02039 percentage points relative to the coarse five-time estimate, a 16.3% reduction.
- **Planning** keeps the highest-ranked 40% of sites, rounded up. Exact marginal scoring and up to eight swaps handle overlapping shadows. The current browser builds all hit lists up front for manual editing. Shortlisting reduces the search pool but does not avoid that initial computation.
- **Independent validation** used a separate 3D ray calculation. Resampling the Campus Core plan every 0.5 m and five minutes gave a gain of 12.91 points across 442,368 observations, compared with 13.05 on the interactive grid.

[Training protocol](docs/optimization.md) · [Full test results](research/benchmark.json) · [Optimality and sensitivity](docs/validation.md) · [Raw audit](research/audit.json)

### A case the AI loses

Open **Model** and select **Explore the one-tree counterexample**. On December 21 in Garden Walk, the model kept 38 sites. The 39th-ranked location would have shaded a gap in the winning plan. Moving the tree from **Site 8** to **Site 79** raises coverage from **53.985% to 54.061%** with the same budget. Site numbers in the interface start at one. The research arrays start at zero.

Across [365 days on three layouts](research/seasonality.json), the learned plan beat full greedy on 13 map-days, tied on 954 and lost on 128. These are repeated observations on three maps. A separate experiment kept each tree fixed throughout the year. Optimizing for four seasons instead of June alone improved mean annual shade by 0.54 to 1.19 points across those maps.

## Architecture

```mermaid
flowchart TD
    D["Seeded district and solar day"] --> S["Geometry engine"]
    S --> M["Existing shade and candidate hit lists"]
    S --> F["Coarse site features"]
    F --> R["Boosted regression trees"]
    R --> Q["Ranked shortlist"]
    Q --> H["Greedy selection and swaps"]
    M --> H
    M --> G["Full greedy control"]
    U["User placement"] --> E["Weighted union scorer"]
    H --> E
    G --> E
    M --> E
    E --> V["3D comparison and exports"]
```

Every two meters along the modeled sidewalks, the scorer checks 17 half-hour timestamps from 9 AM to 5 PM in local solar time. It excludes times when the sun is below the horizon. Each sample carries a synthetic demand weight. The final score is the share of that demand under at least one shadow. Overlapping crowns earn credit only once.

A custom orthographic renderer projects the scene onto layered HTML canvases. The scorer works in world coordinates and uses analytical box and sphere projections. Screen resolution, camera angle and animation speed cannot change the score.

| Component | Implementation |
| --- | --- |
| Scene and rendering | [Seeded districts](dist/district.mjs) · [3D projection and drawing](dist/renderer.mjs) |
| Physics | [Solar position and shadows](dist/physics.mjs) · [Equations and assumptions](docs/physics.md) |
| Learning | [Training](research/train.mjs) · [Boosting](research/boost.mjs) · [Model weights](dist/model.mjs) |
| Optimization | [Site ranking, full greedy and local swaps](dist/optimizer.mjs) |
| Validation | [Independent ray check and branch-and-bound](research/audit.mjs) · [Seasonal sweep](research/seasonality.mjs) |

## Reproduce the results

The runtime, model training and core tests use standard JavaScript and Node built-ins. No package installation is required. The reference run used Node 24.

```sh
node --test
node research/train.mjs
node research/audit.mjs --check
node research/seasonality.mjs --check
node research/profile.mjs
node scripts/figures.mjs
node scripts/offline.mjs HELIOS.html
```

The trainer regenerates the model and benchmark. The two check commands compare new computations against the checked-in results. The profiler prints local wall-clock measurements. The last command bundles the same modules into the portable app.

**Optional browser checks.** With Playwright and its Chromium browser available, run `node scripts/browser-check.cjs`. Set `CHROME_PATH` to test a specific Chrome executable. The 11 workflows check the offline interface at desktop and mobile sizes and save evidence in `artifacts/qa`. The test intercepts outgoing HTTP requests and fails if the app tries to use the network.

## Where the simulation stops

These are generated street grids at 33.64° N, with rectangular buildings, spherical opaque canopies, a flat ground plane and a point sun. The input clock is local apparent solar time. Pedestrian animation is illustrative. The score does not estimate temperature, thermal comfort or health outcomes.

A city deployment would require surveyed buildings and tree inventories, walking counts, seasonally calibrated crowns, underground utility maps, feasible planting setbacks and field validation. The first scaling experiment would defer high-resolution simulation until after site screening, then measure total runtime and lost shade against full greedy.
