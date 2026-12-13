# Trace web app

Run from this folder. Secrets are read from `.env` at the repository root.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app on localhost. |
| `npm run reset-demo` | Puts the open deviations back to their state in the site files: no stages, no CAPA opened in the app, no evaluator results, no action-log entries; ones nobody has started go back unassigned. Never touches deviations that are closed in the site files. Safe to run repeatedly. |
| `npm run results` | Writes `results.html`, the test results as one file for a presentation. |
| `npm test` | Runs the unit tests. |
