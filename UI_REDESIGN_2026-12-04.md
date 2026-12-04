# Planner UI redesign — 4 December 2026

## Purpose

Give the live Dublinbikes shift planner a clear visual identity while keeping the operational decision, evidence, and limitations easy to find.

## Changes

- Added a purpose-generated, illustrative Dublin cycling hero. It is labelled on the page so it cannot be mistaken for an archival photograph or evidence. The compressed JPEG is 316 KB.
- Used a navy, teal, mint, and warm amber palette drawn from the hero. The dark overlay keeps the heading and actions readable across screen sizes.
- Put the decision question and direct planner action in the opening screen. A three-step band explains how current readings, historical rules, and dispatcher review fit together.
- Applied the same typography, colours, spacing, focus states, and card styling across the planner, checked result, station details, evidence, and method sections.
- Added mobile layouts for the navigation, hero actions, workflow, question form, result cards, and evidence sections. The station table keeps horizontal scrolling so column values remain legible.
- Left the checked decision logic, API calls, live/simulated labels, uncertainty statements, and source links intact.

## Verification

- Reviewed local desktop at 1440 × 1000 and a true 390 CSS-pixel mobile viewport. The mobile opening and question form fit without page-level horizontal overflow.
- Confirmed root files and `site/docs` deployment files match, and all referenced site assets exist.
- GitHub Pages deployment completed successfully for commit `a61607f6a4f3b9ed932dfa0bf18b527ad9298be5`.
- Captured the public URL and confirmed it serves the new stylesheet and image. The published desktop screenshot shows the banner and workflow band rendering correctly.

## Presentation note

The hero is a visual illustration. Analysis claims continue to come from the cited Smart Dublin data and the checked planner output.

## Second pass: pilot station output

## Selected direction: Dublin transport

The user selected a premium Dublin transport direction. Added a prominent Leaflet map using live station coordinates and OpenStreetMap streets, a compact selectable station directory, and one selected station inspector. Filters dim unmatched map stations and narrow the directory. Marker and directory selection reveal the same station evidence. The visual system uses deep green, lime accents, warm neutral space, sharper edges and larger editorial headings. Local desktop and 390px mobile fixture checks confirmed eight markers, eight directory entries and one visible detail card; the Above target filter produced two entries and one detail card. Local fixture screenshots omit external street tiles; production tiles are an external dependency, with a directory fallback when the map library is unavailable.

After reviewing the first release, the output still gave a weak sense of priority: a small coordinate plot and a wide table made the eight stations look too similar. The revised result leads with the checked decision, move limit, balanced pickups and deliveries, then a dispatch manifest and a comparable target-gap chart. The target-gap chart uses a shared scale across all pilot stations and explicitly says that a gap alone does not authorise a transfer.

Each station now has a card with current bikes, free docks, a visual target band, 2025 low-bike and low-dock exposure with snapshot denominators, coverage days, last-reported time, reading age, and any review note. Filters show stations below target, above target, or needing review. Selecting a chart row opens the corresponding card. The full audit table remains available in an expandable section.

Verified the balanced 12-bike example and a zero-move example using local fixtures, reviewed the result at desktop and 390 CSS-pixel mobile widths, and checked that the Above target filter shows the two matching pilot stations. These fixtures are local review files under `.qa/`; they are not published as project evidence.
