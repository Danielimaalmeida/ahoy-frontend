# Copilot Instructions (`ahoy-frontend`)

Follow [`.github/instructions.md`](instructions.md) as the canonical working rules for this repository, together with
[`README.md`](../README.md), [`docs/architecture.md`](../docs/architecture.md),
[`docs/design-system.md`](../docs/design-system.md), and [`docs/accessibility.md`](../docs/accessibility.md).

## Ahoy Harness Runs

- **Committing on work-package branches:** When dispatched by the Ahoy harness (`.github/workflows/ahoy.yml` /
  `ahoy-implement.yml`), committing your changes on the assigned work-package branch is expected. Still never push or
  rewrite history — the harness's `publish` job validates and pushes the commit bundle.
- **Verification:** Run `.github/ahoy/verify` on Node 24 (`npm run format`, `npm run lint`, `npm run typecheck`,
  `npm run api:check`, `npm run build`, and `npm test -- --watch=false`) and leave no untracked or unintended dirty
  files behind.
- **Offline and 0 AIU by default:** Never run the app or tests against a live API or the TEST environment.
