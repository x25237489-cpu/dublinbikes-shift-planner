# Restart checkpoint — 4 December 2026

## Resume here

The user approved the latest Dublin transport website design, saying “now this is what i am talking about. top tier”. Preserve this direction. Overall project progress was estimated at approximately 90%, not a predicted grade. Next work is to bring the presentation and submission documents into line with the new website, complete final rubric and live interaction checks, add the student's own reflection, and assemble the final PDF and ZIP.

## Work saved today

- Generated an illustrative Dublin cycling hero, compressed to `assets/dublinbikes-riverside-hero.jpg`, with a visible illustration label.
- Redesigned the visual system, first in `style-v2.css`, then with the approved transport direction in `transport.css`.
- Rebuilt the result with a checked decision panel, shift-limit meter, transfer manifest, target-gap comparison, filters, station evidence and expandable audit table.
- Added `transport.js`: a Leaflet/OpenStreetMap map using current station coordinates, compact station directory, and one selected station inspector. Map and directory selection reveal the same station evidence. Filters narrow the directory and dim unmatched markers. Empty filter feedback is preserved.
- The approved palette is deep green, lime and warm neutrals, with stronger typography and fewer rounded boxes.
- Root website files and `site/docs` deployment files are synchronized. API keys remain outside the browser code.

## Deployment and verification

- Public site: https://x25237489-cpu.github.io/dublinbikes-shift-planner/
- Repository: https://github.com/x25237489-cpu/dublinbikes-shift-planner
- Latest website commit: `70f7daf9106cfd89fda190854829ff226d74fb64`.
- GitHub Pages run `47346360311` completed successfully.
- Earlier result redesign was visually checked with balanced 12-bike and zero-move fixtures, plus a working Above target filter.
- Latest map layout was checked at desktop and 390 CSS-pixel mobile widths: eight markers, eight directory entries, one visible detail panel. Above target filtering produced two directory entries and one visible detail panel.
- Local fixture screenshots omit external street tiles. Production map tiles are an external dependency. Complete a final live interaction and street-map check before submission; do not describe fixture tests as a new live-data end-to-end test.
- Local review files and screenshots are under `.qa/ui-redesign-2026-12-04/` and are excluded from GitHub. They are test fixtures, not analysis evidence.

## Earlier completed work

See `PROJECT_CHECKPOINT_2026-12-03.md` for completed full-year analysis, deterministic policy, live tool, eight-question test log, case-study verification, drafted executive materials and confirmed named Viewer access for Victor to the Google Sheet.

Stage 6 drafts are in `stage6/`: deck PDF and HTML, slide copy, technical appendix, executive memo, operational handover, and AI-use/reflection guide.

## Remaining work

1. Update deck styling and screenshots to match the approved website.
2. Audit the final materials against the original assessment PDF and Excellent criteria; recheck current live interactions, map loading and links.
3. Add the student's 300–500 word personal reflection, written by the student without AI drafting it as required by the brief.
4. Build and verify exactly one combined PDF and one ZIP for Moodle. Include the latest `transport.js`, `transport.css`, hero asset and deployment source in the ZIP.
5. Keep the public webpage and Sheet available until marks are released. Deadline recorded from Victor: 23:59 Thursday 17 December 2026.

## Boundaries to retain

Snapshot exposure does not establish lost journeys or causal redistribution benefit. Shift capacity is hypothetical. Pickups must equal deliveries within the limit. Station timestamps, coverage and exclusions stay visible. Historical source-recorded hours have an unconfirmed time zone. The banner is illustrative. Human dispatcher approval remains required.
