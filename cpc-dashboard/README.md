# CPC dashboard

- `data/agendas.json`: every City Plan Commission item, one entry per case (the only file edited by hand).
- `data/scored.json`: output of `score.mjs`. Do not edit.
- `../index.html`: the published dashboard, rebuilt from `scored.json` by the workflow (GitHub Pages serves it from the repo root).

Run locally: `node score.mjs && node build.mjs` (writes `index.html` at the repo root) (Node 18+, no dependencies).

## agendas.json fields
Per meeting: `date` (YYYY-MM-DD), `agendaUrl`, `items[]`. Per item:
`item`, `case`, `type`, `title`, `location`, `district`, `zoneFrom`, `acres`,
`program` (`sfd`, `sfa`, `mf` in units; `retail`, `office`, `ind`, `lodging` in square feet),
`segs` (new public streets from the plat: `{type, len, width}` in feet), `noNewStreets`, `privateStreets`,
`unitVal` (per-item home value override, e.g. `{"sfd": 372000}`),
`scorable: false` with `statusLabel` and `reason` for items that are not scored (ETJ, minutes, waivers).
Items with no `acres` or no `program` show as "Needs input". Nothing is guessed.

Apartment value: new construction uses $134,350 a unit by default. Set `"existingBuildings": true` on an item to use the $82,426 existing-building value instead.
