# Stage 3 implementation checkpoint — 2 December 2026

## Built and checked

- Created the [hypothetical controls Sheet](https://docs.google.com/spreadsheets/d/16_b0PYkYEKXp2NC_4J-c8pPQKz0Bth6n8BjEj1XvxCk/edit) with eight station rows, a 12-bike shift limit, holds, pickup/delivery caps, and rehearsal fields.
- Built a GitHub Pages frontend in `site/docs/` and a request-time API in `site/worker/`. Each answer fetches the current station GeoJSON and both Sheet tabs, applies the deterministic policy, then optionally requests an AI explanation with a server-side key.
- Generated a compact policy data module from the full-year analysis. Re-ran the Stage 2 policy validation and the API integration test. The fixed baseline remained a balanced 12-bike plan; the smaller-limit case remained balanced at four.
- Created the public [repository](https://github.com/x25237489-cpu/dublinbikes-shift-planner) and uploaded the site, API, analysis scripts, selected processed outputs, and a GitHub Pages workflow. The raw monthly CSVs and all credentials are excluded.
- Started a **temporary free Render API** at `https://dublinbikes-shift-planner-api.onrender.com`. Its first deployment reached `live` and the server started on port 10000. It has no AI key. Cloudflare Worker is preferred for the final relay because a free Render web service sleeps after inactivity.
- After an initial custom Pages workflow failed because Pages was not enabled, GitHub reported a successful **branch/Jekyll Pages deployment** (run 46991434099). This confirms a Pages deployment, not yet that the planner loads at the expected URL: the website content could not be independently fetched. `site/docs/config.js` still has an empty API URL.
- Tightened the station display so historical exposure and source report time remain visible for excluded stations when available. Re-ran policy and API integration checks successfully; the updated code reached `live` on the temporary Render service.

## Still required before live assessment

1. Make the Sheet readable by anyone with the link as Viewer. Its current permission metadata shows owner access only. Check both CSV exports anonymously.
2. Deploy the prepared Cloudflare Worker using `site/worker/README.md`, or explicitly decide to retain Render. Put the AI API key in the host's secret store, never in the repo or browser JavaScript.
3. Confirm the GitHub Pages publishing source serves the planner's `site/docs/` files, set the deployed API URL in `site/docs/config.js`, and check the page anonymously. Confirm an actual live question returns current station timestamps, Sheet controls, a balanced plan, and an AI explanation.
4. Run and record the eight-question test log, including changed controls and a question the evidence cannot answer.

The site must not be described as fully live until these steps have been observed working.
