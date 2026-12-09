# Fiscal impact of El Paso development proposals

Estimates the net annual fiscal impact to the City of El Paso (General Fund plus Sun Metro, minus street costs) of
development applications, using a replica of the EPS Envision El Paso fiscal impact model.

- `fiscal-evaluator/`: the interactive evaluator (`fiscal-evaluator.html`, single file) and its zoning and parking data.
- `cpc-dashboard/`: scores each City Plan Commission agenda item with the evaluator's own engine and builds a dashboard.
- `inbox/`: where new staff reports and plats go.

## Adding proposals
1. Put the PDFs in `inbox/<meeting date>/`.
2. Ask Claude to process the inbox. It reads the files, adds items to `cpc-dashboard/data/agendas.json` and pushes.
3. The `Score agenda items` workflow re-scores everything and commits the refreshed `scored.json` and dashboard.

You can also edit `agendas.json` directly; see `cpc-dashboard/README.md` for the fields.

## Views and assumptions
Lifecycle (default): operating net minus street resurfacing and the full replacement of new public streets.
Operating only: the model as published. Stress: every department fully variable and taxable value at 90%.
Home values come from GEPAR year-to-date residential medians (Nov 2026). Items outside city limits are not scored.

Legistar blocks automated access from cloud servers, so agendas are read through a person's own browser, not by a workflow.
