# Ahoy frontend · progress

Updated 2026-12-12. The one status page: what is proven and how, what is not, and what comes next. Replace it after
each item; never append to it. The detail of a change (its checks, test counts and screenshots) goes in its commit and
pull request, and git history keeps every earlier version of this page (`git show cbb8f39:docs/progress.md` is the last
long one, with an entry per branch since 2026-10-30). The review of both repositories, with its proposals (not yet
agreed), is `ahoy-hosted`'s `docs/harness-review-2026-10-20.md`; the user kept Meetings outside its freeze on
2026-10-24 (`ahoy-hosted` `design.md` §1 and §5).

## Where we are

- **On `main`:** the shell with In progress as the home page (its Ready to start sorted and grouped on
  `feat/in-progress-ready-groups`); Voyages; Set sail with the model catalogue and the plan panel;
  the Docks (the Jira backlog with readiness, harness fit and Refine; Backlog › Defects with Try to fix); the voyage page
  (header with Stop, Resume, Cancel, Start again, Budget, Models, Unblock, Refresh design, Deploy and Release to TEST
  the pull request links and the Waiting for CI panel; tabs Plan, Questions, Work packages, Runs, Gates, Artifacts, Log
  and Models, with Assess comments at the delivery gate); the run detail with live steps; Metrics with Trends; the halt diagnosis;
  knowledge-review lessons; WebEAM sign-in; Meetings (topics, notes, decisions, actions, questions, images, search,
  drafted stories edited in place, Create in Jira and Create in Confluence); the Crew page; Team settings (SonarQube,
  Jira, Teams, Figma with the runner key, Agents, Phases with the plan panel, Defects, Branch releases, Pull request
  comments, Meetings, People with each person's side, Confluence, My Copilot token) and the Setup page; the Product
  page (admins only) with proposals to Jira or a meeting, look-ups and Apply.
- **On `feature/R3DA-15825-silent-token-renewal-ahoy`** (not merged): initialize automatic silent access-token renewal
  after auth initialization when enabled and authenticated. The default, local, TEST and local-TEST environment configs
  enable it. Build, typecheck, lint and all 4,225 tests pass on Node 24; `npm run format` still reports the existing
  formatting issue in this page. No TEST environment was contacted.
- **How it is proven.** Every screen is proven by unit and component tests on the mock backend (Crew and Team settings
  over `HttpTestingController`). On 2026-11-07 every page was opened in Chromium on `ng serve` against a local
  `ahoy-hosted` with fictional data, for layout only; the inline story edit was seen in Chromium against a local API at
  1280px and 390px, in light and dark, with the keyboard path. No flow (a voyage to `done`, a gate, a Teams, Figma,
  Jira or Confluence call) has run against `npm run dev -- --simulate` end to end, a live API or TEST, and no
  Playwright e2e, 200% zoom or screen-reader check has run.
- **On `plan-ui-redesign`** (R3DA-15818, pull request open): the Plan tab draws the Cartographer's plan as an outline
  (`domain/plan-outline.ts`): stats line, section nav, repositories with their rows, decisions, acceptance criteria
  table, risks, a "Since revision N" box and, beside it, "Approve the plan?" with a checklist that never blocks. A plan
  that does not follow the planner's format keeps the old markdown view. The mock seeds follow the new format. Proven
  by unit and component tests, plus the real TEST plan seen by the user in Chromium (a fenced block in "In short" was
  fixed after it); no 200% zoom or screen-reader check. Not drawn yet: `## Flow` (steps table) and its `plantuml`
  diagram, which show as markdown and source.
- **On `feat/defect-reproduction`** (not merged): Team settings › Environments (add, edit, remove, Test sign-in),
  Defects › Reproduction, and in Backlog › Defects the verdict and Reproduce. Besides their tests, the three were
  opened in Chromium on 2026-11-15 against a local `ahoy-hosted` API of `feat/environment-sign-in-test` with no
  dispatcher (0 AIU, fictional data, the verdict written into the database by hand), at 1280px and 390px, light and
  dark, the dialogs opened with the keyboard and closed with Escape. No reproduction or Test sign-in has run.
- **On `feat/reproduction-evidence`** (not merged, on top of the branch above): a verdict's tag in Backlog › Defects
  opens the reproduction's steps, screenshots and recording under the defect. Seen in Chromium against a local API with
  fictional evidence (0 AIU); no run has produced any.
- **On `feature/R3DA-15316-defect-auto-reproduce`** (not merged): an environment's form sign-in may be a login over
  several pages, as ordered steps (type the user, type the password, pick an option, click), for single sign-ons such
  as ACME's WEB-EAM (`ahoy-hosted` migration 0062, `SignInStep`). Covered by its tests only; not opened in a browser,
  and no Test sign-in has run with steps.
- **The required checks rarely ran.** They need Node 24 and the company's private registry (`@acme-fedev/*`), which a
  cloud session cannot reach: most branches since 2026-11-05 ran substitutes instead (Node 22 or 26, the auth library
  stubbed in `node_modules`). The last full run with the real auth library was `feature/R3DA-14787-cli` (2026-11-11,
  Node 24.22.2 through `npx node@24`): format, build, typecheck, lint and `ng test` (220 files, 3,809 tests) passed.
  The latest substitute run, `feat/conversation-cap-ceiling` (2026-11-16, Node 24.22.3 through `npx node@24`, the
  auth library stubbed): build, typecheck, lint and format passed; `ng test` ran 238 files and 4,103 tests with three
  failures, all in `app.config.spec.ts`, which needs the real library's `MockAuthService` the stub lacks.
- **Contract:** the vendored `openapi/ahoy-v1.yaml` follows `ahoy-hosted`'s `main`, with the Product page's model and
  team defaults (migration 0055: `/settings/product`, a conversation's `model`, `jiraProject`, `confluenceSpaces` and
  `teamDefaults`, a turn's `mentions`) and defect reproduction (PRs #126 to #128 and #130, migrations 0056 to 0059: the
  environments, `Defect.reproduction` and its `evidence`, `reproduceDefect`, `testEnvironment`, `getDefectEvidence`,
  the reproduction fields of `DefectSettings`) and a conversation's `budgetCapNanoAiu`, and on
  `feat/reproduction-settings-ui` its branch of the same name (PR #132, migration 0060: `reproduceAllowedHosts` and
  `evidenceDays` of `DefectSettings`); `schema.d.ts` and the test mirror are generated from it. Deploy that API and its
  migrations with or before this front end: an older API sends none of them, and the pages refuse its answer.
- **On `feat/meeting-series-ux`** (PR #98, not merged; needs `ahoy-hosted`'s PR #134 deployed first, because the guard
  requires `startsAt`, `endsAt` and `timeZone` on a series): Repeats in New meeting, a page per series, Edit (this
  session only, or this and the following sessions; a series with nothing planned from its page), Plan next, Every
  week on a one-off meeting, and Stop repeating.
  Besides its tests, it was opened in Chromium against a local `ahoy-hosted` API with fictional data at 1280px and 390px.

- **Deploy to a slot** (PR #100 with `ahoy-hosted`'s PR #139, merged): one Deploy menu in the voyage header (Any free
  slot, each slot with its state, then TEST through Branch releases); a lease card under the header (queued,
  deploying, ready, failed; the commits running; Open slot, Extend, Release); in Team settings › Environments, an
  environment's Deploy (none or a slot) and the Slots block. Unit and component tests only, with substitutes (Node 22,
  private packages stubbed, no build); not opened in a browser and not run against an API.
- **On `feat/acceptance-evaluation`** (not merged; needs `ahoy-hosted`'s PR #140 deployed first): **Evaluate** on a
  ready lease's card, inactive with the API's reason beside it and as its tooltip when it would be refused, and the
  Acceptance evaluation card with each criterion's result and its evidence; a reproduction's evidence now shows through
  the same `ui/evidence` components. Copilot review fixes sort commit labels, use lease-specific reason IDs, test shared
  evidence mapping and keep evaluation reads inside the guarded command. Full repository checks pass on Node 24; not
  opened in a browser and not run against an API.

## Not checked yet

What each feature still needs beyond the tests above. Its pull request has the detail.

| Feature                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Not checked yet                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In progress (`/`): a board of five equal columns (Ready to start, Plan, Build, Deliver, Done) from `GET /flow`, with each card's turn, pull requests, slot and release, wider than other pages on a wide screen; Ready to start sorted and grouped (readiness, Jira status, sprint) as chosen and remembered on the browser, three a group with Show N more and Not ready closed at first; Done three with Show N more and "still open" on an open pull request; Team settings › Jira › Ready to start | A browser; an API with ahoy-hosted's `GET /flow` and migration 0077; `npm run build` and `app.spec`, which need `@acme-fedev/auth`; a screen reader; 390px |
| The Product page (`/product`, admins only): proposals, look-ups, Apply, a model each, team defaults, read keys                                                                                                                                                                                                                                                                                                                                                                                         | A browser after this branch; the stream on an API; a live session; Apply on a real Jira                                                                    |
| Team settings › Figma › Runner key (generate, show once, copy, replace, remove)                                                                                                                                                                                                                                                                                                                                                                                                                        | A browser and an API; a run fetching node trees with the key saved in GitHub                                                                               |
| Environments, Defects › Reproduction, the verdict and Reproduce in Backlog › Defects                                                                                                                                                                                                                                                                                                                                                                                                                   | A Test sign-in and a reproduction that ran (a cluster Job); a screen reader; 200% zoom                                                                     |
| A reproduction's steps, screenshots and recording under its defect; the Defects cards below 1280px                                                                                                                                                                                                                                                                                                                                                                                                     | Evidence a real run kept, a 24 MiB recording, an expired file; a screen reader; 200% zoom                                                                  |
| Create in Confluence, Team settings › Confluence                                                                                                                                                                                                                                                                                                                                                                                                                                                       | A real Confluence; updating a page once it exists is not built                                                                                             |
| Each person on a side of a meeting (People, `MeStore`)                                                                                                                                                                                                                                                                                                                                                                                                                                                 | A browser                                                                                                                                                  |
| Backlog layouts; still pages on load (Voyages, Meetings)                                                                                                                                                                                                                                                                                                                                                                                                                                               | A browser                                                                                                                                                  |
| The 7 empty states (Voyages, Meetings, notes)                                                                                                                                                                                                                                                                                                                                                                                                                                                          | A browser, against the designs; the first-use copy for Voyages and Meetings is ours, not the designer's                                                    |
| The `local` configuration (`npm run start:local`, no WebEAM)                                                                                                                                                                                                                                                                                                                                                                                                                                           | A browser against a running API                                                                                                                            |
| Design system re-sync, `docs/accessibility.md`, the a11y fixes                                                                                                                                                                                                                                                                                                                                                                                                                                         | The `focus`, `line-strong` and dark `danger` overrides are not yet published to the design-system artifact                                                 |
| Metrics › Trends                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Seen on the in-browser mock before the review fixes, not after; not against an API                                                                         |
| Defects table, defect start as a named person                                                                                                                                                                                                                                                                                                                                                                                                                                                          | A browser or an API                                                                                                                                        |
| Plan panel and its models in Team settings › Phases, including per-planner editable cap shares (1–80%, all or none)                                                                                                                                                                                                                                                                                                                                                                                    | An API with a saved panel and backend support for `sharePercent`                                                                                           |
| D23 steps 1 to 5: meeting side names, People, Setup, My Copilot token, MCP defaults                                                                                                                                                                                                                                                                                                                                                                                                                    | An API                                                                                                                                                     |
| Meeting notes UX (move a topic anywhere, one-off Jira target, search)                                                                                                                                                                                                                                                                                                                                                                                                                                  | Against a local API                                                                                                                                        |
| Meeting series: Repeats, the series page, Edit (this session or from it on), Stop repeating                                                                                                                                                                                                                                                                                                                                                                                                            | A run of the repo's checks with the real `@acme-fedev` packages (a local auth stub stood in); a screen reader; a retry after the first session fails; TEST |
| Voyage page tidy-up: header More menu, Jira link on the key, phase names, PR comments folded, delivery decision                                                                                                                                                                                                                                                                                                                                                                                        | Against a local API and a real Jira link from Settings; a screen reader on the More menu                                                                   |
| Cancel and Start again, Deploy and Release to TEST, Assess comments, CI wait panel, artifacts list                                                                                                                                                                                                                                                                                                                                                                                                     | A browser or an API                                                                                                                                        |
| Deploy menu to a slot or TEST, the lease card, Environments › Deploy and the Slots block                                                                                                                                                                                                                                                                                                                                                                                                               | A browser; a local API; a real `slot-deploy` run on a slot; a screen reader                                                                                |
| Evaluate on the lease card, the Acceptance evaluation card, the shared evidence gallery                                                                                                                                                                                                                                                                                                                                                                                                                | A browser; a local API; an evaluation that ran (a cluster Job); a screen reader                                                                            |
| Environments › Other accounts (add, edit, remove; each one's Test sign-in)                                                                                                                                                                                                                                                                                                                                                                                                                             | A browser; an API with `ahoy-hosted` PR #142; a Test sign-in that ran; a screen reader                                                                     |
| The API calls an evaluation or a reproduction made, under the browser's reports                                                                                                                                                                                                                                                                                                                                                                                                                        | A browser; an API with `ahoy-hosted` PR #143; a run that called an API                                                                                     |
| Team settings navigation in groups (Connections, Delivery, Testing, Team) with lines between them                                                                                                                                                                                                                                                                                                                                                                                                      | A browser (unit-tested only)                                                                                                                               |
| Team settings › Test files (add, replace, remove, limits); the files an evaluation used, under its results                                                                                                                                                                                                                                                                                                                                                                                             | A browser; an API with `ahoy-hosted` PR #145 (migration 0075); an evaluation that uploaded a file; a screen reader                                         |
| Team settings › Pull request comments › Copilot review (comment or native); Assess comments counts Copilot's                                                                                                                                                                                                                                                                                                                                                                                           | None of the repo's checks ran (no `@acme-fedev` registry in the cloud session); a browser; an API with ahoy-hosted's `copilotComment`                      |
| Silent access-token renewal                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | After deployment, verify `grant_type=refresh_token` in the browser's Network tab after 45–65 minutes; no TEST verification has run yet                     |

## Proof

- **Accounts review fixes:** unreadable saved passwords must be re-entered for every retained account; named-account
  test results keep stable live-status elements. Full repository checks pass on Node 24 with the real private packages,
  using offline unit/component tests only. No API, browser, Playwright e2e or screen-reader check ran.
- **`api:check`:** its mirror half passes; its `schema.d.ts` half fails, also on `main`, because the file is kept
  Prettier-formatted and `openapi-typescript --check` compares the raw output. The formatted output of
  `npm run api:types` is byte-identical to the committed file. Generation ignores defaults when deciding whether
  properties are optional, as defaults do not make a contract field required.
- **Merged without any Angular check:** "Blocked is not Ended" (PR #31) and its review fixes, Meetings slice 2, slice 3
  and the grill discard fix (their sessions ran only a stand-in `tsc`, the pure specs and Prettier).
- **CI:** none runs on github.com. `test.yml` and `lints-format.yml` call `ATC-GitHub/reusable-workflows` on
  `atc-ubuntu-latest`, which do not exist there, and `npm ci` needs the private registry for `@acme-fedev/*`.

## Open decisions

- Whether to wire the mock backend back into a build (`start:mock`) or delete it.
- `@acme-fedev/auth` is `^8.0.0` in runtime dependencies (the rule is exact pins) and `@acme-fedev/playwright-helpers`,
  a test helper, is a runtime dependency. Changing either is a dependency change and needs approval.

## Next, in order

0. **Decide on the review** (its §7): above all, nothing merges without a check that ran. Keep one source of truth:
   the company copy is synced here by copying its working tree over `main`, which on 2026-11-12 brought back three
   config files `main` had removed as unread (now removed again). Pull `main` into the company copy before the next
   sync, and delete there what `main` deletes: `.prettierrc.json`, `eslint.config.mjs`, `.tool-versions` and
   `proxy.conf.mjs`.
1. **Test files.** Merge and deploy `ahoy-hosted` PR #145 (migration 0075, `ahoy-migrate --dry-run` first) before
   `feat/test-files`, whose guard expects `files` on every evaluation.
2. **The Product page's session cap** (`feat/conversation-cap-ceiling`, with `ahoy-hosted`'s branch of the same name):
   the Cap field takes up to the conversation's `budgetCapNanoAiu` (`AHOY_MAX_PHASE_BUDGET_AIU`); review and merge,
   the API first or together. Then the user tries the page against `npm run dev -- --simulate` and says whether the
   per-conversation look-ups stand.
3. **Defect reproduction** (`ahoy-hosted`'s PRs #126 to #128 and #130 are merged; the allowed hosts and evidence days
   in Team settings › Defects are `feat/reproduction-settings-ui`, with PR #132, to merge together). On TEST, after the
   deploy: check the allowed hosts, add the environment, Test sign-in, then one Reproduce from the Backlog, and open
   its verdict to see the screenshots and the recording, before turning Reproduce before starting on.
4. On a machine with the private registry and Node 24, repeat the full check with the real `@acme-fedev/auth`:
   `npm ci`, then `npm run build && npm run typecheck && npm run lint && npm test && npm run format`. Fix or drop
   `test:scripts`.
5. Make CI run where the reusable workflows and the registry exist (the company GHES), and require it before merging.
6. **Before the next TEST deploy** (with `ahoy-hosted`'s, see its `docs/progress.md`): mount a `/config.json` with
   FIO's `auth` (realm and client from `environment.test.ts`, and the three redirect URIs exactly as FIO's client
   registered them: today's build sends `<origin>/`, and `<origin>//ui/oauth/silent-refresh.html` for silent refresh)
   and `jiraBaseUrl` (`https://atc.acmegroup.net/jira`), then sign in once on TEST; after that, drop the values from
   `environment.test.ts` so the image carries no team's (audit #16).
7. **After the deploy, on TEST:** an admin saves our team's two meeting side names in Team settings › Meetings (or the
   meeting pages and Confluence copies say "Us" and "Stakeholders"); each person saves and tests their Copilot token in
   My Copilot token; check the plan panel's section as an admin; check the 7 empty states against the designs (light,
   dark, 390px), agree the first-use copy with the designer, and move the 3 app icons into the design system.
8. Run the app against a local `ahoy-hosted` (`npm run dev -- --simulate`, 0 AIU, every migration applied): start a
   voyage, approve the plan, follow it to `done`; then Unblock, Retry and Accept on a package, Refresh design and
   Meetings (an action ticked done, two browsers on one meeting in progress, a screenshot pasted into a note and opened
   large, a meeting cancelled and one marked done, a question answered after its meeting ended and reopened, a topic
   moved to a one-off, a one-off's Jira target and a drafted story, search, undo a removal) and Crew (add the team, a
   swap for a holiday, its Undo) and Team settings (`AHOY_SECRETS_KEY`, `AHOY_ADMIN_QNUMBERS`: add a server, put a
   repository on it, change its host with the token, and read the history; connect a fake Jira, preview a query, set a
   board and add a fixed field; connect a fake Teams webhook and send a test card, save a fake Figma token and test it,
   generate a runner key and replace it, turn Business-rule review on and see the confirmation; lower a phase's cap,
   raise one with the confirmation, and save a catalogue; at the delivery gate, Assess comments with a note; set a
   defects query and priorities, wait for a pass, ignore a defect and undo it; add a repository's release workflow and
   deploy a package's branch with a fake `gh`).
9. Meetings, next slices in `ahoy-hosted` `design.md` §5: a topic from a note and a story placeholder in one click, then
   updating a meeting's Confluence page once it exists.
10. Only if the review's freeze is not agreed: the hosted features with no screen yet (the review's follow-ups and the
    fixers' answers beside the delivery gate, the anchor amendment beside a `child_ready` rejection).
11. **Meeting series** (PR #98 with `ahoy-hosted`'s #134, after its #133): review and merge the API first, deploy it, then
    the front end. Then the user tries a series on a local API: creating one, Edit from a session, Stop repeating, and
    Every week on a one-off meeting.

Each step: the full check above on Node 24, then replace this page. Never contact TEST or a `--live` API without
explicit approval.
