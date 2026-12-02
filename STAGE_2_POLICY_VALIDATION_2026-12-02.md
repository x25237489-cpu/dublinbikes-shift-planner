# Stage 2 — Decision Policy validation

The [one-page Decision Policy](DECISION_POLICY.md) is the rule source. This note tests its deterministic calculation on a **frozen example**, not a current dispatch instruction. The Smart Dublin [station GeoJSON](https://data.smartdublin.ie/dublinbikes-api/bikes/dublin_bikes/current/stations.geojson) was captured on 2 December 2026 at **21:17:29 UTC**; per-station reports range in age. The hypothetical Sheet inputs for this check are a **12-bike shift limit**, maximum pickup and delivery of 12 per pilot station, all stations enabled, no holds or notes, and no rehearsal overrides. The matching historical bin is **winter, weekday, source-recorded hour 21**. All eight bins have more than 100 valid 2025 snapshots.

## Baseline example

| ID | Station | Captured bikes / free docks | Historical median and target band | Relevant risk | Assigned move | Reading age |
| ---: | --- | ---: | ---: | --- | --- | --- |
| 10 | Dame Street | 15 / 1 | 14; 11–12 bikes | Critical low-free-dock | 0 | 1m 39s |
| 61 | Hardwicke Place | 0 / 25 | 1; 5–7 bikes | Critical low-bike | **Receive 5** | 6m 23s, aging |
| 65 | Convention Centre | 7 / 33 | 2; 8–10 bikes | Critical low-bike | **Receive 1** | 1m 23s |
| 86 | Parkgate Street | 38 / 0 | 35; 28–30 bikes | Critical low-free-dock | **Release 7** | 8m 11s, aging |
| 89 | Fitzwilliam Square East | 3 / 37 | 0; 8–10 bikes | Critical low-bike | **Receive 5** | 2m 20s |
| 90 | Benson Street | 5 / 35 | 3; 8–10 bikes | High low-bike | **Receive 1** | 4m 02s |
| 93 | Heuston Station (Central) | 40 / 0 | 35; 30–32 bikes | Critical low-free-dock | 0 | 4m 54s |
| 100 | Heuston Bridge (South) | 25 / 0 | 24; 18–20 bikes | Critical low-free-dock | **Release 5** | 10m 17s, aging |

Requests total **14 bikes** and offers **24**; the hypothetical limit caps the proposal at **12**. The sorted recipient order is **89, 61, 65, 90**, and donor order **100, 86, 93, 10**. The resulting transfers are **100→89: 5**, **86→61: 5**, **86→65: 1**, **86→90: 1**. Thus pickups **5+7=12** equal deliveries **5+5+1+1=12**. Station 86 still has one bike above its target maximum, and station 90 remains two below its target minimum: the limited shift improves them without claiming to finish every need. Aging readings require dispatcher review before any real action.

## Controlled policy scenarios

| Change from baseline | Checked result |
| --- | --- |
| Reduce hypothetical shift limit from 12 to 4 | Exactly **4** bikes, all **100→89**, with pickups = deliveries = 4. Station 89 remains below its target; the shortfall is shown. |
| Turn rehearsal mode on and set station 89's two override columns to **12 bikes / 28 free docks** | Station 89 no longer requests bikes. The plan becomes **9** balanced bikes, marked **simulated**. |
| Make station 100's report **901 seconds old** | Station 100 is excluded as stale. The proposal still balances **12** bikes using other donors; the exclusion is displayed. |
| Set station 100's dispatcher hold to true | Station 100 is excluded and the remaining plan is reallocated; the hold reason is displayed. |
| Supply only one of station 89's two rehearsal override values | Station 89 is excluded with an incomplete-pair reason; the missing value is never treated as zero. |
| Duplicate a Sheet station ID | The input is rejected before planning, so a later row cannot silently replace an earlier row. |

The [validation result](data/processed/policy_validation_2026-12-02.json) and [validation script](scripts/validateDecisionPolicy.mjs) assert these quantities, tie-break order, station caps, post-move physical bounds and equality of pickups and deliveries. The [target file](data/processed/pilot_inventory_targets_2025.csv) contains **1,536** station-season-day-hour bins and reconciles **503,811** valid pilot snapshots to the historical risk bins; every target band satisfies its capacity bounds. Reproduce Stage 2 after Stage 1 with `node scripts/runDublinbikesStage2.mjs`. The [evaluation function](scripts/evaluateDecisionPolicy.mjs) can be reused by the live tool, which must fetch current data and the Sheet anew on every question.

## Interpretation limit

The example shows arithmetic feasibility under current bike/dock counts and the chosen hypothetical limits. It does **not** establish vehicle availability, travel time, route feasibility, staffing, costs, lost demand or a causal improvement. The dispatcher must check those outside the tool. A live answer must use its own new feed timestamp rather than this frozen 2 December snapshot.
