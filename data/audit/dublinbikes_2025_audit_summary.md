# Dublinbikes 2025 raw data audit

Completed 2 December 2026. Source: [Dublin City Council / Smart Dublin Dublinbikes dataset](https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab), licensed Creative Commons Attribution. This audit covers all twelve published 2025 station-status CSV files. The [download manifest](../raw/dublinbikes_2025/download_manifest.json) records exact source URLs, file sizes and SHA-256 hashes. The [machine-readable audit](dublinbikes_2025_audit.json) contains daily counts and station-level details. Rerun the download with `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Download-Dublinbikes2025.ps1`, then the audit with `node scripts/auditDublinbikes2025.mjs` on a computer with Node.js.

## Record counts and coverage

| Month | Raw CSV rows | Days observed | Stations | Gaps over 30 minutes per station |
| --- | ---: | ---: | ---: | ---: |
| January | 608,128 | 31 | 114 | 145 |
| February | 547,552 | 28 | 114 | 91 |
| March | 629,103 | 31 | 114 | 15 |
| April | 610,962 | 30 | 114 | 226 |
| May | 640,308 | 31 | 115 | 300 |
| June | 606,948 | 30 | 115 | 583 |
| July | 601,170 | 30 | 115 | 470 |
| August | 639,029 | 31 | 115 | 9 |
| September | 622,950 | 30 | 115 | 16 |
| October | 642,050 | 31 | 115 | 6 |
| November | 613,896 | 30 | 115 | 15 |
| December | 614,521 | 31 | 115 | 13 |
| **Total** | **7,376,617** | **364 of 365** | **115 distinct** | **1,889** |

The portal's indexed datastore totals sum to 7,157,682. Its May count is 528,977 versus 640,308 raw CSV rows; its August count is 531,425 versus 639,029 raw CSV rows. The other ten indexed totals match the raw CSV counts. An independent line count of the May and August files also confirmed 640,308 and 639,029 data rows, respectively. Use the raw CSVs as the analysis source and record this discrepancy as a verification finding.

The files contain no rows dated outside their named month. Every calendar day appears except **6 July 2025**, which has no records. February's first record is **1 February 2025 at 16:50**, so that day is incomplete. Some stations have gaps longer than 30 minutes; the audit records 1,889 such within-month gaps and their maximum length by month. A gap count alone is not a measure of missing demand.

## Structure and validity

- All twelve files use the same 15-column header. The audit found **zero malformed rows**, malformed timestamp strings, missing station IDs, negative bike/dock values, nonpositive capacities, duplicate station-timestamp pairs or out-of-order station timestamps.
- Each of the `is_installed`, `is_renting` and `is_returning` flags is false in **13,666 rows**. The overlap between these sets has not yet been checked. Such rows should not be treated as ordinary availability failures.
- **78 rows** have `num_bikes_available + num_docks_available > capacity`; three of those include a bike or dock count individually above capacity. Inspect these before defining the valid analysis population.
- No station's reported capacity changed within the 2025 files. The full-file identity check also found no within-ID name or coordinate changes, and no identical name or coordinate assigned to two IDs. This finds no evidence of an ID change in these fields; it cannot prove that no operational renaming or replacement occurred. Station **70, Barrow Street**, appears in eight months; a full-year comparison must account for its shorter observed history.
- Historical records cover **115 station IDs**. The live feed checked on 2 December 2026 had **113 IDs**: historical IDs **30** and **92** were absent from the live feed. Do not put an unmatched historical station in the live pilot without resolving its status.

## Analysis continuation

The [preparation and exploratory analysis](../processed/exploratory_findings_2025.md) now defines valid observations, reconciles rows and bike/dock totals, and calculates each station's **share of valid snapshots** near empty or near full with coverage reported beside it. Time-weighted exposure is a secondary sensitivity check. Confirm the time zone of `last_reported`, test sensitivity to the provisional 10% cutoff, then choose at least six currently live stations for the Sheet using documented criteria. Derive action thresholds only after these choices are fixed.

The data-quality findings do not establish that a transfer would prevent a lost journey.
