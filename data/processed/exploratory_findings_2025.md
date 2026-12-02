# Dublinbikes 2025 preparation and exploratory findings

Prepared 2 December 2026 from all twelve [Dublin City Council / Smart Dublin 2025 station-status CSV files](https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab). Updated after Victor's proposal feedback: the primary measure is now the **share of each station's valid snapshots**, with coverage beside it. These are exploratory findings for policy design, not an approved dispatch rule. The [annual reconciliation](preparation_reconciliation_2025.json), [station summary](station_exposure_2025.csv), [network time summary](network_time_exposure_2025.csv) and [station time summary](station_time_exposure_2025.csv) preserve the outputs. The scripts in `scripts/` reproduce them.

To reproduce the exact outputs on a machine with Node.js, run `node scripts/runDublinbikes2025.mjs` from the project root after downloading the files with `scripts/Download-Dublinbikes2025.ps1`. The runner processes each monthly file separately, then combines the results; this leaves file-boundary intervals unmeasured by design.

## Provisional metric card

**Primary measure:** low-bike and low-dock snapshot exposure. A station is near empty when `num_bikes_available / capacity <= 0.10`; it is near full when `num_docks_available / capacity <= 0.10`. The 10% cutoff is a stated exploratory judgement, not a threshold learned from the dataset. For each measure, the numerator is **valid snapshots** in that state and the denominator is **all valid snapshots for the same station and period**. Report the valid snapshot count and observed-day coverage next to each station's percentage. This is not a measure of trips, attempted rentals, failed returns or lost journeys.

**Period and unit:** the published January–December 2025 files; station ID, recorded clock hour, weekday/weekend and meteorological season. The CSV timestamps have no explicit time zone. Clock-hour findings must be interpreted as *recorded time* until the publisher's time zone is confirmed. Winter is December–February, spring March–May, summer June–August and autumn September–November.

**Inclusions and exclusions:** use a row only when all three operating flags are true; capacity and bike/dock counts are nonnegative integers within capacity; bikes plus docks do not exceed capacity; and bikes and docks are not both zero. The last condition removes observations that provide no usable stock or free-dock information despite a positive reported capacity. Snapshot percentages are the primary result. For a secondary time-weighted sensitivity check, carry a valid reading forward only to the next reading of the same station within the same monthly file when the interval is greater than zero and at most **15 minutes**. Leave longer gaps and month boundaries unmeasured.

**Definition owner:** in this hypothetical operation, the Head of Operations would approve a policy definition after the analyst checks it against the raw Smart Dublin files and station-status feed. Final action thresholds must be derived and tested separately from the stated 10% availability cutoff.

## Preparation reconciliation

| Quantity | Before preparation | After preparation | Difference |
| --- | ---: | ---: | ---: |
| Station records | 7,376,617 | 7,309,767 | 66,850 excluded |
| Sum of available-bike counts across records | 88,500,217 | 88,404,323 | 95,894 excluded |
| Sum of available-dock counts across records | 143,836,465 | 143,694,901 | 141,564 excluded |

The exclusion reasons overlap: 13,666 rows have an operating flag false, 78 have bikes plus docks above capacity, three have an individual bike or dock count above capacity, and 59,415 show both zero bikes and zero docks. The **union** of excluded rows is 66,850; adding the reason counts would double-count some records. No row had a nonpositive capacity. The 7,309,767 valid rows still far exceed the brief's 100,000-row minimum.

The **7,309,767 valid snapshots** are the denominator pool for primary station and time-window measures. Each station's output includes its own valid count, valid observed days, and the share of its raw rows retained. For the secondary check, accepted consecutive readings produce **7,305,179 intervals** covering **58,863,700 station-minutes**. Another 3,230 valid-prior intervals are longer than 15 minutes; their 598,090 minutes are not imputed. Separate monthly runs omit file-boundary intervals.

## Preliminary findings

1. **An apparent top-priority station is unusable as historical evidence.** Before the both-zero check, York Street West (station 51) ranked first for low-bike observations: 46,024 rows passed the other checks and showed both zero bikes and zero free docks. After excluding such readings, it has **zero valid 2025 observations**. Calling it the highest redistribution need would confuse unusable station data with observed demand. It should not be selected for a history-based pilot without further evidence.
2. **The same hour can imply opposite actions at different stations.** On weekdays in recorded hours 07:00–09:59, Benson Street (station 90) was low on bikes in **314 of 7,930 valid snapshots, 4.0%**. At 17:00–19:59, it was low on bikes in **5,669 of 7,014, 80.8%**. Heuston Bridge South (station 100) went the other way: **61.7%** low-bike snapshots early versus **0.3%** later; its near-full share reached **81.9%** later. Both stations have 364 valid observed days in the year. The direction persists under a stricter zero-availability measure and across the four seasons. These are availability patterns, not observed trip flows or proven benefits from moving bikes.
3. **Raw counts can change station priority.** Among 113 stations with at least 300 valid observed days, New Central Bank (station 66) ranks **46th** by its number of low-bike snapshots but **54th** by its low-bike snapshot share; Heuston Station Car Park (station 94) moves from **68th** to **62nd**. A limited-resource ranking must use the share and show coverage beside it, rather than using raw counts.
4. **Seasonal differences exist at network level but are smaller than some station-hour differences.** Across valid snapshots, the near-empty share was **23.31% in winter** and **26.64% in autumn**. Restricting to the 113 stations with at least 300 valid observed days gives **23.38%** and **26.86%**, respectively, so the direction survives this station-composition check. This is a within-2025 comparison, not a year-on-year trend or an explanation of what caused the difference.

## Checks and boundaries

- An independent direct scan of January's raw CSV for station 90 counted **5,724 raw rows, 5,660 valid rows and 2,617 low-bike snapshots**. All three match the monthly prepared station summary.
- The annual station summaries sum to 7,376,617 raw and 7,309,767 valid records; the station-time and network-time bins each sum to the same 7,309,767 valid snapshots. Their secondary minute totals also reconcile to 58,863,700.
- As a sensitivity check, Benson Street's weekday low-bike percentages using eligible minutes were 4.6% early and 81.1% later, close to the primary snapshot percentages of 4.0% and 80.8%.
- Stations 90 and 100 were also present under the same IDs in the current public station feed when checked on 2 December 2026. Their live availability is time-sensitive and is not part of the 2025 historical percentage.
- The source does not identify attempted rentals, failed returns, staff moves, available vehicles or actual relocation costs. A low availability rate is a risk indicator. It cannot establish unmet demand or the effect of an intervention.
- The time zone remains unconfirmed. Verify it before making a claim about a Dublin commute hour. The 10% cutoff is a stated judgement and needs sensitivity checks; the 15-minute cap applies only to the secondary time-weighted check.

## Next decision

Use the lecturer's proposal feedback and this evidence to choose the pilot stations, test sensitivity to the near-empty/full definition, and calculate data-derived action thresholds. The live tool's advice must also respect today's bike and dock counts, station status, the hypothetical relocation limit and dispatcher notes. The Decision Policy must make total pickups equal total deliveries within that limit and specify a deterministic tie-break. Do not select York Street West (no usable 2025 evidence) or a station absent from the current feed without resolving its status.
