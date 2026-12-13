## Agent skills

### Issue tracker

Issues and specs live in this repo's GitHub Issues, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels are used as-is: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.

## Git workflow

- Never commit directly to `main`. Work on a short-lived branch named for the piece of work (`fda-pipeline`, `site-generator`, `app-investigation`).
- One logical change per commit, with a message that says what changed and why. Data refreshes are committed separately from code.
- Open a pull request to `main` when a piece of work reaches a working state (at least at each checkpoint in `docs/plan.md`). The pull request description says what was built, how it was checked, and what is still open.
- Ella merges pull requests. Agents do not merge to `main` or force-push.
- Never commit secrets, the raw downloads in `data/fda/raw/`, or the site answer key.
