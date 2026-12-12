# HELIOS shade model

## What a score means

Coverage estimates the share of **weighted pedestrian samples in direct-beam shade**. A sample represents one location at one solar time. The weight represents relative pedestrian demand. It has no fixed conversion to a count of people.

The baseline includes buildings and existing trees. The proposed plan adds the selected tree crowns. A pedestrian already in shade earns no extra credit for a second overlapping shadow. A change from 15% to 20% represents a gain of 5 percentage points.

For a plan $P$, a binary indicator $b_i$ marks an existing shadow at sample $i$, and $H_j$ holds the newly shaded sample indices for tree $j$. The score is

$$
C(P)=\frac{\sum_i w_i\,\mathbf{1}\{ b_i=1\;\lor\; i\in\bigcup_{j\in P}H_j\}}{\sum_i w_i}.
$$

HELIOS evaluates equally weighted time snapshots. In the default study there are 17 half-hour snapshots from 09:00 through 17:00, including both endpoints. Any snapshot at or below the geometric horizon gets zero weight. For example, the last snapshot on December 21 at 33.64° N is already after sunset. A study with zero total weight returns a numeric zero as a guard value, with `study.total === 0` signaling that coverage is undefined.

## Sun and coordinates

The scene uses a flat ground plane at $y=0$. Distances are in metres. Positive $x$ points east, $y$ up and $z$ south. The unit vector $s=(s_x,s_y,s_z)$ points from the observer toward the sun. Azimuth increases clockwise from true north, and altitude is measured from the horizon.

The engine uses a 365-day calendar at latitude 33.64° N. The [NOAA General Solar Position Calculations](https://gml.noaa.gov/grad/solcalc/solareqns.PDF) supply the fractional-year approximation for solar declination. The input is local apparent solar time. Hour angle is $15^\circ(h-12)$, so the sun crosses the meridian at noon by definition. Civil clocks in California include longitude, equation-of-time and daylight-saving offsets. Converting a wall-clock observation requires handling those offsets first.

For the supplied latitude, the approximation gives a solar-noon altitude of roughly 79.8° on June 21 and 32.9° on December 21. Both noon azimuths are due south. The model uses a point sun with parallel rays and neglects refraction.

## Geometric tests

**Buildings.** A building is an opaque, axis-aligned prism with a centered rectangular footprint. The shadow polygon is the footprint swept by the roof displacement $-h(s_x,s_z)/s_y$. The analytical test uses the three separating axes of that polygon. They are east, south and the normal to the displacement. The renderer gets a convex hull of projected corners.

**Trees.** Each tree has a spherical crown with center $(x,y,z)$ and radius $r$, with $y\ge r$. Its projected center on the ground is $(x,z)-y(s_x,s_z)/s_y$. For a point with offset $(u,v)$ from that center, intersection with the crown is equivalent to

$$
(u s_z - v s_x)^2 + s_y^2(u^2+v^2)\le r^2.
$$

This ellipse has semiaxes $r/s_y$ and $r$. The ground polygon uses 64 vertices for rendering. Its area is within 0.2% of the continuous ellipse. The scoring calculation uses the analytic inequality, independently of camera position, frame resolution or the polygon tessellation.

## Reproduce a score

Run this from the project root with Node.js. The first five sites illustrate indexing and have no special recommendation status.

```sh
node --input-type=module -e "import {district,STUDY_HOURS} from './dist/district.mjs'; import {buildStudy,evaluate} from './dist/physics.mjs'; const s=buildStudy(district(142),172,STUDY_HOURS); const p=evaluate(s,[0,1,2,3,4]); console.log({baseline:p.baseline,coverage:p.coverage,points:100*(p.coverage-p.baseline)})"
node --test test/physics.test.mjs
```

`buildStudy` sorts sample coordinates along the east axis once, then tests only samples inside each projected east-west bounding interval. Its output uses time-major indexing, so `i = timeIndex * study.sampleCount + sampleIndex`. Each candidate has a sorted sparse list of newly shaded indices. `evaluate` copies the baseline mask and marks the union of the selected lists. Calling it for another plan leaves the study intact. Rebuild the study after changing a building, tree, sample, date or time grid.

The tests independently trace rays in 3D using interval clipping for boxes and closest-point distance for spheres. A fixed-seed comparison checks the baseline, combined plan, individual candidate contributions and point queries across 500 sample positions, 11 times and five days. Additional checks cover solar geometry, tangencies, sub-horizon hours, overlapping shade, zero demand and outline area.

## Interpretation limits

All district layouts and demand weights are synthetic. Uniform opaque crowns approximate mature canopy geometry. Trunks, wind, leaf density, seasonal foliage, diffuse radiation, cloud cover, terrain and surrounding buildings beyond the scene are omitted. A sample on an edge counts as shaded. The output estimates a sampled shade fraction. Temperature, thermal comfort, water use, species viability, underground utilities and construction clearance require separate models or field data.

An independent ray test checks the implementation against its geometry assumptions. Real-world validation would also require surveyed geometry, observed canopy transmissivity, measured pedestrian flows and time-matched shadow observations.
