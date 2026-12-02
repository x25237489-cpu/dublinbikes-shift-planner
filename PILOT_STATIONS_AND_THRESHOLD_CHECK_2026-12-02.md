# Dublinbikes pilot shortlist and threshold check

Status: exploratory analysis for the Decision Policy, 2 December 2026. Historical figures use all twelve 2025 CSV files. The live feed is a one-time audit snapshot, **not** a substitute for reading the feed at each tool question.

## Sources and repeatability

- Historical source: [Smart Dublin Dublinbikes dataset](https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab). The 2025 files and SHA-256 manifest are under `data/raw/dublinbikes_2025/`.
- Current source: [Dublinbikes station GeoJSON](https://data.smartdublin.ie/dublinbikes-api/bikes/dublin_bikes/current/stations.geojson). The captured audit copy is `data/audit/live_station_snapshot_2026-12-02.geojson`, downloaded at 21:17:29 UTC on 2 December; it listed 113 stations.
- Reproduce cutoff test: run `checkThresholdSensitivity2025()` from `scripts/checkThresholdSensitivity2025.mjs` with a Node.js runtime. Its output is `data/processed/threshold_sensitivity_2025.csv`. It uses the same validity rules as `scripts/analyzeDublinbikes2025.mjs` and independently reconciles **7,309,767** valid snapshots.

## Timestamp finding and remaining limit

The CSV `last_reported` text has **no time-zone indicator**, and the [resource data dictionary](https://data.smartdublin.ie/dataset/dublinbikes-api/resource/ab8604b5-9fe4-4e7b-b112-6ebacdfd039d) calls it a timestamp without defining the zone. On the 2025 spring clock-change date, 30 March, the CSV contains observations in every recorded hour from 00 to 23, including 01. This pattern is consistent with UTC rather than Dublin civil time, whose 01 hour was skipped that day. The current feed's numeric `last_reported` is a POSIX timestamp, and its `last_reported_dt` text matched its UTC conversion in the December audit snapshot. The [GBFS specification](https://old.gbfs.org/specification/) defines POSIX timestamps in seconds since 00:00 UTC on 1 January 1970.

**Conclusion:** Treat 2025 hour labels as *source-recorded hours, provisionally UTC*. The evidence supports UTC, but the CSV publisher has not explicitly confirmed its historical conversion. Before labeling charts as Dublin local commute hours, obtain publisher confirmation or run an analysis converting provisional UTC to Europe/Dublin and show the one-hour summer shift. Until then, label windows `recorded 07:00–09:59` and `recorded 17:00–19:59`.

## Cutoff sensitivity

Near empty means available bikes or free docks **at or below** the stated share of that row's capacity. The 10% cutoff is an exploratory *judgement*, not an empirically estimated action rule. The denominator is valid snapshots for the same station and window. The table shows percent of valid full-year snapshots; 5% and 15% are controlled alternative definitions.

| Station ID and name | Valid snapshots | Valid observed days | Bikes ≤5% | Bikes ≤10% | Bikes ≤15% | Free docks ≤5% | Free docks ≤10% | Free docks ≤15% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 Dame Street | 65,675 | 364 | 1.7% | 3.5% | 5.2% | 18.8% | 33.0% | 44.7% |
| 61 Hardwicke Place | 55,827 | 364 | 65.4% | 78.2% | 84.2% | 0.0% | 0.0% | 0.1% |
| 65 Convention Centre | 67,101 | 364 | 31.0% | 46.5% | 57.1% | 3.2% | 4.9% | 6.6% |
| 86 Parkgate Street | 66,521 | 364 | 9.5% | 14.1% | 17.5% | 21.6% | 30.6% | 36.6% |
| 89 Fitzwilliam Square East | 57,178 | 363 | 54.8% | 70.0% | 79.9% | 0.5% | 0.6% | 0.6% |
| 90 Benson Street | 68,549 | 364 | 25.4% | 39.8% | 49.8% | 4.5% | 6.8% | 9.3% |
| 93 Heuston Station (Central) | 58,539 | 364 | 16.3% | 17.6% | 18.9% | 30.7% | 35.8% | 39.2% |
| 100 Heuston Bridge (South) | 64,421 | 364 | 10.5% | 13.0% | 15.1% | 35.8% | 42.9% | 48.1% |

The high bike-shortage group (61, 89, 65) and high free-dock-shortage group (100, 93, 10, 86) keep those broad roles under both alternative cutoffs. The exact percentages change substantially, so the final tool must display the cutoff and must not present its 10% result as a natural law. Because bicycle counts are integers, a percentage cutoff corresponds to different whole-bike limits by capacity: at 10%, capacity 16 means at most 1 available bike/dock; capacity 25 means at most 2; capacity 40 means at most 4.

The time contrast also survives the alternative definitions. Benson Street's valid weekday recorded 07:00–09:59 snapshots are near empty of bikes in 2.1%, 4.0%, and 6.7% at the 5%, 10%, and 15% cutoffs, versus 60.8%, 80.8%, and 90.6% at recorded 17:00–19:59. Heuston Bridge South moves in the opposite direction: 55.4%, 61.7%, and 65.2% low-bike shares early, versus 0.3% at all three cutoffs later. Its later low-free-dock share is 74.9%, 81.9%, and 86.1% respectively. These are exposure measurements, not counts of failed journeys.

## Pilot selection

The audit matched 113 of 115 historical IDs to the 113-station live snapshot. Pre-set eligibility: at least **350 valid observed days** in 2025 and **50,000 valid snapshots**, plus an exact historical-to-live name and capacity match on the audit date. That leaves 110 eligible stations. IDs 51 and 70 fail coverage; ID 34 passes coverage but changed from **Portobello Harbour, capacity 30** in the historical record to **Lennox Street, capacity 40** in the live snapshot. It needs a separately documented mapping and recalibration before use, so it is excluded from this pilot.

Select **eight** of the eligible stations: 61, 89, 90, 65, 100, 93, 10, and 86. They include persistent bike-shortage cases, persistent free-dock-shortage cases, a strong time-of-day reversal, and a more mixed station. All eight were live-matched by ID, name and capacity in the audit snapshot; each has 363–364 valid observed days and more than 55,000 valid snapshots. This is a purposeful case-study sample, **not** a representative estimate for the whole network. Historical risk describes a station and time window; it does not mean every snapshot or shift requires a transfer.

## Decision Policy handoff

1. Retain the judged 10% threshold for historical exposure reporting, with 5% and 15% as sensitivity checks. Set the *action* threshold separately from the observed distribution of station-time exposure and test whether a small change reverses the recommended transfer.
2. Read current bike/dock counts, operating flags, capacity and `last_reported` on every question. Stop or flag stale, closed, missing, or remapped stations. The audit snapshot showed that station 100 could already be several minutes older than other stations; a universal feed update time would hide that.
3. Give each pilot station a target band for the upcoming shift window. A proposed move must remain physically feasible at both ends; total pickups must equal total deliveries and be no greater than the hypothetical shift relocation limit.
4. Predefine the station priority and tie-break in code. The AI response may explain the computed plan but must not invent or alter bike quantities.
