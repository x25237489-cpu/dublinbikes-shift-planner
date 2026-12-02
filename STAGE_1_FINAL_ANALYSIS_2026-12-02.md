# Stage 1 — 2025 Dublinbikes analysis and metric card

Status: complete for policy design, 2 December 2026. All historical results use the twelve 2025 monthly station-status CSV files from [Dublin City Council / Smart Dublin](https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab). The figures below describe **observed availability exposure**, not attempted journeys, lost journeys, trip demand, or the causal effect of moving bikes.

## Metric card

| Field | Definition |
| --- | --- |
| Decision supported | For selected stations, whether a dispatcher should review a balanced bike-transfer plan for the upcoming shift, subject to current stock, dock space, operating status and a hypothetical bike-move limit. Historical risk alone never authorises a transfer. |
| Grain and period | `station_id` × recorded hour × weekday/weekend × meteorological season, using January–December 2025. All 12 published CSVs are included. |
| Primary low-bike exposure | Count of **valid** snapshots with `num_bikes_available / capacity <= 0.10`, divided by all valid snapshots for the same station and period. |
| Primary low-free-dock exposure | Count of **valid** snapshots with `num_docks_available / capacity <= 0.10`, divided by all valid snapshots for the same station and period. This measures near-full exposure. |
| Cutoff provenance | The 10% availability cutoff is an analyst judgement. Full-year results at 0%, 5%, 15% and 20% are saved in `data/processed/threshold_sensitivity_2025.csv`; 5% and 15% are the main controlled alternatives. Whole-bike boundaries vary by station capacity. |
| Denominator and coverage | Always show numerator, valid snapshot count and valid observed days out of 365 beside a rate. `valid_snapshot_coverage_pct` in the station file means valid/raw records, **not** coverage of all possible clock times. A zero denominator has a blank/undefined rate, never 0%. |
| Validity rule | Keep only rows with all three operating flags true, positive integer capacity, nonnegative integer bike/dock counts no greater than capacity, bikes + docks no greater than capacity, and at least one bike or free dock. Reasons for exclusion may overlap. |
| Secondary check | Time-weighted exposure carries a valid reading to the next reading of the same station only when the interval is >0 and ≤15 minutes within a monthly file. It is a sensitivity check, not the primary measure requested by Victor. |
| Missingness and time zone | 6 July has no observations; 1 February starts at 16:50; individual stations have gaps. Historical timestamp text has no explicit zone. The daylight-saving pattern supports UTC, but publisher confirmation is outstanding. Label analysis hours **source-recorded** until resolved; do not claim a precise Dublin local commute hour. |
| Definition owner and review | In the hypothetical case study, the Head of Operations approves the policy and resolves disputed thresholds after the analyst checks raw records, coverage and current station status. |

## Full-file preparation and reproducibility

The raw CSVs contain **7,376,617** station records across 115 station IDs. After the stated validity rule, **7,309,767** remain; 66,850 are excluded. The sum of bike counts changes from 88,500,217 to 88,404,323, and free-dock counts from 143,836,465 to 143,694,901. Exclusion reasons overlap and must not be added as if disjoint. The annual station and station-time snapshot counts reconcile to 7,309,767. The secondary method covers 58,863,700 eligible station-minutes.

Run `node scripts/runDublinbikes2025.mjs` from the project root after downloading the files with `scripts/Download-Dublinbikes2025.ps1`. The runner creates monthly and annual summaries, cutoff sensitivity, empirical risk bands and the controlled-change result. The raw-file [manifest](data/raw/dublinbikes_2025/download_manifest.json) records URLs and hashes. Main outputs are [station exposure](data/processed/station_exposure_2025.csv), [station-time exposure](data/processed/station_time_exposure_2025.csv), [reconciliation](data/processed/preparation_reconciliation_2025.json), [cutoff sensitivity](data/processed/threshold_sensitivity_2025.csv), [risk thresholds](data/processed/risk_thresholds_2025.json), [pilot risk bins](data/processed/pilot_risk_bins_2025.csv), and [controlled-change result](data/processed/controlled_change_result_2025.json).

## Five checked insights

1. **Can an apparent top-priority station be a data-quality artefact?** York Street West (51) has 52,333 raw rows but **zero valid snapshots** and zero valid observed days. Before the both-zero usability rule, 46,024 rows passed the other checks while reporting both zero bikes and zero free docks, making its raw low-bike count look unusually large. **Check:** reconcile raw versus valid station rows and inspect the overlapping both-zero exclusion; the final rate is blank, not 0%. **Decision consequence:** exclude station 51 from history-based prioritisation unless its status is independently resolved. Its records do not show lost journeys.

2. **Does station and time change the likely direction of need?** Benson Street (90) has **314/7,930 = 4.0%** low-bike snapshots on recorded weekday 07:00–09:59, versus **5,669/7,014 = 80.8%** at 17:00–19:59. Heuston Bridge South (100) has **3,943/6,391 = 61.7%** low-bike snapshots early and **18/5,877 = 0.3%** later; its later low-free-dock share is **4,813/5,877 = 81.9%**. Each has 364 valid observed days. **Check:** the opposing directions persist at the 5% and 15% cutoffs and after removing winter. **Decision consequence:** the policy must use the upcoming recorded time window and current inventory; one annual network ranking cannot specify transfer direction.

3. **Do raw low-bike counts fairly rank stations with unequal observation counts?** Among 113 stations with at least 300 valid observed days, New Central Bank (66) ranks **46th** by low-bike snapshot count but **54th** by its station share (17,559/73,902 = 23.8%); Heuston Station Car Park (94) moves from **68th to 62nd** (12,269/56,292 = 21.8%). **Check:** recompute both descending rankings from the saved station CSV using the same 113-station coverage screen and station ID as a deterministic tie-break. **Decision consequence:** use within-station shares, display the denominator and coverage, and never prioritise from raw counts alone.

4. **Does the observed exposure vary within the year?** Network low-bike exposure is **407,972/1,749,918 = 23.31%** in winter and **495,965/1,861,623 = 26.64%** in autumn. **Check:** restrict both seasons to the same 113 stations with at least 300 valid observed days; the rates remain **23.38%** and **26.86%**. **Decision consequence:** season belongs in the historical risk lookup, but this within-2025 difference does not establish a year-on-year trend or a cause.

5. **Does day type matter within the same recorded hours?** At Benson Street, recorded 17:00–19:59 low-bike exposure is **5,669/7,014 = 80.8%** on weekdays versus **893/2,323 = 38.4%** on weekends. At Heuston Bridge South, low-free-dock exposure in the same hours is **4,813/5,877 = 81.9%** on weekdays versus **689/2,350 = 29.3%** on weekends. **Check:** each weekday/weekend direction holds separately in winter, spring, summer and autumn. **Decision consequence:** do not apply a weekday evening rule indiscriminately to weekend shifts.

## Three substantive verification checks

1. **Independent raw-file computation:** a separate direct scan of January 2025 station 90 counted 5,724 raw rows, 5,660 valid rows and 2,617 low-bike snapshots. These matched the prepared January station output. This checks parsing and the validity/cutoff rule on source records independently of the annual summaries.
2. **Whole-file accounting and denominator challenge:** raw and valid record counts, bike/dock totals, monthly sums, annual station sums and station-time sums reconcile. Station 51's undefined rate and the two station-rank shifts expose the decisions that would change if invalid rows or raw counts were used. The annual 10% counts in the independent cutoff output match the existing station summary for **all 115 station IDs**, with zero mismatches.
3. **Definition, coverage and period sensitivity:** for the eight pilot stations, the broad bike-shortage and free-dock-shortage roles persist at 5%, 10% and 15%; a common-station screen preserves the winter/autumn direction. The predicted non-winter change below tests whether specific policy-relevant patterns depend on winter. These checks do not prove an intervention would work.

## Predicted controlled change: result

The [prediction was recorded before calculation](data/audit/controlled_change_prediction_2026-12-02.md): remove winter while keeping the 10% cutoff, validity rules, stations and time windows fixed. All three predictions held. Hardwicke Place remained **33,743/42,102 = 80.15%** low-bike; Heuston Bridge South remained **21,136/49,367 = 42.81%** low-free-dock. Benson Street remained **117/5,913 = 1.98%** low-bike early versus **4,318/5,197 = 83.09%** later, an **81.11 percentage-point** gap. This supports the stability of those descriptive patterns over the non-winter period; it does not validate transfer effectiveness.

## Empirical risk calibration for the Decision Policy

The [pilot selection](PILOT_STATIONS_AND_THRESHOLD_CHECK_2026-12-02.md) has eight live-matched, high-coverage stations: 10, 61, 65, 86, 89, 90, 93 and 100. To compare station-time exposure, screen the 2025 station IDs against the captured live audit by ID, name and capacity, require ≥350 valid days and ≥50,000 valid snapshots per station, and ≥100 snapshots per season × day-type × recorded-hour bin. This leaves **110 stations and 21,120 bins**. Give each bin equal weight and use nearest-rank percentiles. Choosing the upper quartile and top decile is an explicit *policy judgement*; the resulting numerical cut points are data-derived:

| Exposure measure | High: ≥75th percentile | Critical: ≥90th percentile |
| --- | ---: | ---: |
| Low-bike snapshot share | **43.63%** | **63.48%** |
| Low-free-dock snapshot share | **11.11%** | **29.84%** |

These are **historical risk labels**, not instructions to move bikes. The final Decision Policy must combine them with a fresh station reading, target bike/dock bands, physical feasibility, balanced pickups and deliveries, dispatcher notes and the hypothetical shift limit. A different percentile choice would change the labels; the numbers should be visible rather than hidden in AI prose. In the 1,536 pilot bins, no bin is simultaneously high in both low-bike and low-free-dock exposure under these thresholds.

## Limits to carry forward

Repeated snapshots are correlated, observation spacing is imperfect, and the 2025 files lack 6 July and part of 1 February. A rate is a proportion of **observations**, not a proportion of customer attempts. The eight pilot stations were purposefully selected and do not estimate the whole network. Historical-to-live station identity must be checked again when the tool runs; station 34 already changed name and capacity between 2025 and the audit feed. The source-recorded hour may differ from Dublin local time in summer. The current feed can be stale by station and must show each `last_reported` timestamp. The next stage is the one-page Decision Policy and its live target-band calculation.
