# Dublinbikes Shift Planner

A Big Data and AI final project case study for a hypothetical Dublinbikes dispatcher. The planner uses all twelve 2025 station-status files to define low-availability exposure and time-specific target bands. At question time, it reads the current Dublinbikes station feed and a Google Sheet of hypothetical shift controls, computes a balanced transfer proposal, and asks server-side AI to explain the checked figures.

## Project status

The analysis and deterministic decision policy are complete. The public website and Worker are being connected. Until the Worker URL and its API secret are configured, the website cannot answer live questions.

## Key definitions

- Near empty/full: bikes or free docks at or below 10% of reported station capacity, a stated judgement.
- Exposure: qualifying valid station snapshots divided by all valid snapshots for the same station and period. Coverage accompanies the rate.
- The plan's pickups must equal deliveries and stay within the hypothetical shift move limit. Dispatcher review is required.
- Snapshot exposure is **not** a count of lost journeys or proof that a transfer will improve demand outcomes.
- Historical timestamps lack a publisher-confirmed time zone. Clock-hour results are source-recorded; live matching uses a provisional UTC assumption.

## Files

- [`site/docs/`](site/docs/) — GitHub Pages frontend.
- [`site/worker/`](site/worker/) — Cloudflare Worker, deterministic policy, compact 2025 summary, and deployment notes.
- [`scripts/`](scripts/) — download, preparation, analysis, sensitivity, policy validation, and Worker tests.
- [`data/processed/`](data/processed/) — selected reproducible summary outputs. The raw monthly CSVs are excluded; download them from [Smart Dublin](https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab) using the supplied script.
- [`DECISION_POLICY.md`](DECISION_POLICY.md) — the operational rules and tie-breaks.
- [`STAGE_1_FINAL_ANALYSIS_2026-12-02.md`](STAGE_1_FINAL_ANALYSIS_2026-12-02.md) and [`STAGE_2_POLICY_VALIDATION_2026-12-02.md`](STAGE_2_POLICY_VALIDATION_2026-12-02.md) — evidence and checks.

## Sources

[2025 historical station status](https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab) · [Current station feed](https://data.smartdublin.ie/dublinbikes-api/bikes/dublin_bikes/current/stations.geojson) · [Hypothetical controls Sheet](https://docs.google.com/spreadsheets/d/16_b0PYkYEKXp2NC_4J-c8pPQKz0Bth6n8BjEj1XvxCk/edit)
