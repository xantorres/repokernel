# Changelog

All notable changes to this project will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- `rk validate --rule CODE=SEVERITY` changes the severity of one finding code,
  or drops it with `ignore`. The `rk-validate` action exposes it as the
  `rule-overrides` input.

### Changed

- Relicensed from MIT to Apache 2.0. Versions already published remain under MIT.

## [1.33.1] - 2026-06-10

### Added

- Trusted Fallow quality gate workflow that compares changed code against
  base-branch baselines and blocks newly introduced dead code, duplication, and
  complexity findings.
- Baseline drift guard with regression tests and a maintainer refresh command
  for updating Fallow baselines deliberately.

### Changed

- Fallow is pinned to a fixed analyzer version, and baseline refresh output is
  formatted before commit so local quality checks and CI stay aligned.

## [1.33.0] - 2026-06-02

### Changed

- The reviewer gate now records its verdict in a first-class, signed
  `reviewer_gate` snapshot on the review file instead of the shared
  `review.verdict` field. The snapshot carries its own reviewer, attempt,
  verdict, reviewed commit range, and an HMAC signature keyed by a
  machine-local secret (`~/.repokernel/gate.key`). Because no other command
  writes that key, `rk review-sprint`, `rk review-panel`, `rk review-verdict`,
  and `rk re-review` can no longer clear or overwrite a recorded gate decision.
- `rk close` (and every path through it — `rk ship`, autonomous runs, epic
  close) now requires **both** the built-in/panel review verdict **and** the
  gate snapshot to be green, using most-restrictive-wins composition. The
  snapshot must be present, signature-valid, bound to the current review
  attempt, accepted, and content-fresh against its reviewed commit — always on,
  not bypassable with `--skip-checks`.

### Added

- `reviewer_gate` snapshot integrity validation. Live `rk validate` flags a
  shipped, gate-required sprint whose **present** snapshot is not accepted, on a
  stale attempt, or base-drifted (`REVIEWER_GATE_NOT_ACCEPTED`,
  `REVIEWER_GATE_ATTEMPT_MISMATCH`, `REVIEWER_GATE_STALE`). A **missing**
  snapshot on already-shipped history is audit-scope only
  (`rk validate --audit` → `REVIEWER_GATE_MISSING`), so upgrading a repo with
  pre-snapshot shipped sprints does not flood live validation. Signature
  authenticity is enforced at close, the only path that ships.
- `rk status` surfaces the gate verdict and attempt alongside the review.

### Migration

- Existing review files parse unchanged (the field is optional). A project that
  configures a reviewer gate and has a sprint already in review from before this
  change has no snapshot yet; run `rk review-gate <sprint-id>` once to record
  one before closing. Projects with no configured reviewer gate are unaffected.

## [1.32.0] - 2026-06-02

Workflow ergonomics, validation, and ship-safety fixes from a dogfooding
retrospective.

### Added

- `rk start-next` resolves the next runnable (or dependency-unblocked planned)
  sprint and starts it in one step, enqueuing a planned candidate via the
  existing `--enqueue` path. `--dry-run` previews the target; `--lane` / `--epic`
  scope the resolution.
- `rk audit-trail <epic>` shows every sprint in an epic — base_sha, end_sha,
  reviewer, verdict, and changed-file count — in one view (text or `--json`),
  replacing per-entity `rk inspect` calls during handoffs.
- `rk create sprints --from <file>` batch-creates sprints from a YAML list in a
  single process. Ids are still allocated by rk (contiguous), and every entry —
  plus each referenced epic and queue — is validated up front, so malformed
  input fails the whole batch before anything is written.
- `rk re-review <id>` reopens a `changes_requested` / `rejected` review (resets
  the verdict to pending, clears findings and command evidence) and increments a
  new `review_attempt` counter, so rk tracks how many times a sprint has been
  sent back and nudges escalation after repeated rounds. `review_attempt` is
  surfaced in `rk inspect`.
- `rk review-create --reviewer <name>` overrides the stamped reviewer per review
  when the configured default is wrong (e.g. during a config transition).
- `rk ship --allow-dirty` skips the pre-ship dirty-tree gate.
- An always-on P2 validation rule flags required sprint sections (Objective,
  Acceptance criteria) left as the scaffold placeholder. `rk doctor` now reports
  a sprint `base_sha` / `end_sha` that no longer resolves to a commit.

### Fixed

- The `rk ship` dirty-tree gate is scoped to the sprint's `allowed_paths`: only
  uncommitted in-scope work blocks the ship, and out-of-scope working-tree
  changes are ignored. Previously any dirt anywhere blocked the ship.
- The diff-paths gate reports in-scope vs out-of-scope counts
  (`N in-scope, M out-of-scope`) instead of one bundled changed-file count that
  mixed scaffolding with implementation.
- `rk close` blocks an accepted verdict when the in-scope file set changed since
  the review recorded it (bypassable with `--skip-checks`; `rk ship` re-reviews
  at HEAD and is unaffected).
- Post-`create epic` / `create queue` hints surface `--body-file`, so sprint
  bodies are authored through rk rather than written directly.

### Changed

- The review frontmatter gains a `review_attempt` field (defaults to `1`);
  existing reviews parse unchanged, no migration required.

## [1.31.0] - 2026-05-31

### Added

- Project-level `pathPolicy.alwaysAllowed` / `pathPolicy.alwaysGenerated` config.
  Paths listed here are merged into every sprint's effective scope at gate time,
  so cross-cutting monorepo files — chiefly the root lockfile — no longer read as
  out-of-scope violations and no longer have to be repeated in each sprint's
  `allowed_paths`. `alwaysGenerated` is still filtered against RepoKernel control
  paths, so it cannot widen scope onto plan state.
- Strict planning flags a workspace package whose manifest no sprint is scoped to
  create (`SPRINT_PACKAGE_MANIFEST_UNOWNED`). When a sprint touches
  `packages/<name>/` but no sprint owns `packages/<name>/package.json`, the
  package can never be built and a per-package build or typecheck cannot pass;
  `rk validate --strict` now surfaces this at plan time instead of letting the
  run deadlock. The check is FS-aware and stays quiet once the manifest exists.

### Fixed

- The operator skill's trust-error guidance now recommends the additive
  `rk trust grant agent` / `rk trust audit --apply` remediation instead of a `>`
  redirect that would overwrite other repositories' grants (completing the
  trust-hint fix shipped in 1.30.0).

## [1.30.0] - 2026-05-31

### Added

- `rk import <plan.yaml>` creates a whole roadmap — epics and sprints with
  dependencies, path scopes, and bodies — from one declarative YAML file. Ids are
  allocated by rk; `depends_on` is written with local aliases and resolved to real
  S-NNN ids (forward references included). `--dry-run` previews without writing;
  `--skip-existing` makes re-runs idempotent. `rk export` emits the current project
  in the same schema (with `alias` = id) so a project round-trips. The plan schema
  is versioned (`schemaVersion: 1`) and strict.
- `rk create sprint --body <markdown>` (and `--body -` to read from stdin)
  authors the sprint body non-interactively, so the scaffolded placeholders no
  longer have to be hand-filled. Mutually exclusive with `--body-file`. The
  path-policy denial message for sprint files now states that editing the body
  is fine — only frontmatter is owned by rk.
- `rk gate add <gate-name> --sprint <S-NNN>` declares a human checkpoint on
  planned/pending/queued sprints at planning time (repeatable `--sprint`), so a
  run pauses before them. Resolve with the existing `rk gate resolve`. Sprints
  that have already started are rejected.
- `rk chain <E-NNN>` is now a shorthand for `rk chain preview --epic <E-NNN>`,
  matching how `rk wave` and `rk run` accept an epic id directly. A sprint id or
  other non-epic argument is rejected with a usage error instead of the previous
  `unknown command` message.

### Changed

- `--allowed-path`, `--denied-path`, `--allow`, and `--deny` no longer split
  their values on commas. Each flag value is now a single literal glob, so brace
  globs like `apps/web/{routes,shell}/**` are preserved verbatim; pass multiple
  globs by repeating the flag. `--ac` is likewise no longer comma-split, so an
  acceptance criterion may contain commas.

### Fixed

- `rk create epic`, `rk create sprint`, and `rk create review` now refresh
  `registry.json` atomically, so `rk registry --check` no longer reports
  `REGISTRY_DRIFT` immediately after creating an entity.
- `rk help <command> [subcommand]` now prints that command's help (e.g.
  `rk help create sprint`) instead of the status dashboard, and works without an
  initialized project.
- `rk init` now scaffolds the default lane's queue file, so a fresh project
  validates clean on its configured lane instead of reporting `UNKNOWN_LANE` and
  `SPRINT_LANE_HAS_NO_QUEUE` for every sprint created on it.
- `TRUST_DENIED` errors now suggest additive remediation (`rk trust grant agent
  <name>` or `rk trust audit --apply <repo>`) instead of a `>` redirect that
  would overwrite grants for other repositories. The `rk trust audit` footer
  warns about the same hazard.

## [1.29.0] - 2026-05-29

### Added

- `codex-danger` agent preset — runs `codex exec` with `--sandbox danger-full-access`
  for tasks that need network access or have to reach outside the worktree.

### Changed

- The `codex` preset now defaults to `--sandbox workspace-write`, confining edits
  to the isolated worktree with the network off. Full host access moved to the new
  `codex-danger` preset. Runs that previously relied on `--agent codex` reaching
  the network (e.g. installing dependencies) should switch to `--agent codex-danger`.
- Repositioned the README around the safety story — isolation, review gates, merge
  safety, and recovery — with a new "How RepoKernel differs from agent-native
  workflows" section. The headline now matches the package description: "Run AI
  coding agents in isolated Git worktrees, with checks before merge."

## [1.28.0] - 2026-05-28

### Added

- `rk hotfix --lane <name|auto>` places a hotfix on a named lane, or with
  `auto` on the first free lane (falling back to `policies.defaultLane`, with a
  note, when none is free). The default with no flag is unchanged.
- `rk hotfix --allow <glob>` scopes a hotfix to specific paths; a hotfix left
  with an empty `allowed_paths` now warns that it is unscoped.
- `rk queue move <S-NNN> --from <lane> --to <lane>` relocates a queued sprint
  between lanes in one step, preserving its `queued` status (no remove/re-add
  churn). Appends to the target before removing from the source, so an
  interrupted move fails safe toward a recoverable duplicate, never a lost slot.
- `rk rebase-sprint <S-NNN> --to <ref>` realigns an active sprint's recorded
  `base_sha` (default `HEAD`) after out-of-band commits land beneath it. It
  rewrites recorded state only; it does not run a git rebase.
- `rk fork-hotfix-from <S-NNN> "<reason>"` spins a review-skipping hotfix off an
  active sprint onto a free lane, inherits the parent's `allowed_paths`, records
  `forked_from` / `parent_base_sha`, and prints the exact `rk rebase-sprint`
  follow-up. It does not mutate the parent.

### Changed

- `rk status --brief` now reports per-lane availability (`lanes[]`) and a single
  exact `nextCommand` to run next.
- `rk close` reports structured phase timings (`precheck`, `checks`, `mutate`,
  `commit`) and a baseline-aware warning summary (`N new, M baseline-suppressed`).

## [1.27.5] - 2026-05-28

### Changed

- Updated current skills, plugin docs, CI examples, and agent docs for
  RepoKernel 1.27.4 command behavior.
- Changed the built-in Codex preset to the current non-interactive
  `codex exec` invocation.
- Replaced drift-prone pricing tables with qualitative guidance and provider
  pricing links.

### Fixed

- Documented `rk wave plan` as the canonical wave-planning command and
  clarified that legacy spellings are compatibility aliases only.
- Corrected review-evidence examples so gate-satisfying evidence executes the
  command instead of importing an exit code.
- Kept release version pins in current docs aligned with package versions
  during release.

## [1.27.4] - 2026-05-28

### Added

- `rk blockers` reports sprint blockers and workspace warnings as structured,
  read-only diagnostics.
- `rk gates --profile focused --explain` previews the gate plan before
  execution.
- Review evidence can now supersede an earlier evidence hash while preserving
  the full audit trail.

### Changed

- Sprint lifecycle gates now classify changed files as sprint-owned,
  lifecycle-owned, generated, external dirty, or committed out of scope.
- `rk review-create --sprint` links the sprint to its pending review and
  returns recovery-oriented next actions.
- `rk status --brief --json` reports both queued and planned next actions.

### Fixed

- Uncommitted external workspace dirt is reported without blocking
  sprint-owned review, gate, and ship flows.
- Review evidence commands run through the login shell on POSIX by default and
  include sanitized PATH diagnostics for command lookup failures.
- Configured-check failures are classified from bounded, redacted output so
  sprint-owned, out-of-scope, and environment failures route differently.

## [1.27.3] - 2026-05-28

### Added

- Stable brief text and JSON output for `rk status`, `rk next`,
  `rk validate`, `rk inspect`, and explicitly requested `rk gates --brief`.
- Evidence-backed `rk ship --evidence-cmd` close flow with policy-gated
  automatic review recording.
- Sprint budgets, focused agent briefs, dispatch preflight JSON, and richer
  wave-plan JSON for safer parallel execution.

### Fixed

- `rk next` now reports unqueued runnable work using the same dependency rules
  as the scheduler.
- Sprint budget checks now count the current diff without double-counting
  committed, staged, and unstaged lines.
- Wave-plan JSON now uses a stable repo-root path marker for broad overlaps.

## [1.27.2] - 2026-05-27

### Fixed

- Strict corpus regression now checks the default live validation scope, so
  historical audit-only planning debt does not block the external corpus guard.
- Explicit `REPOKERNEL_STRICT_CORPUS` paths now fail fast when the corpus config
  is missing instead of falling back to another local checkout.

## [1.27.1] - 2026-05-27

### Fixed

- Publish workflow now uses npm trusted publishing instead of a long-lived
  registry token, and package metadata is normalized for `npm publish`.

## [1.27.0] - 2026-05-27

### Added

- `rk validate --strict` adds opt-in sprint planning-contract checks for
  substantive Objective, Scope in, Acceptance criteria, dependency sync, and
  `allowed_paths` drift.
- `rk inspect <id> --full` prints the full sprint markdown body while keeping
  default inspect compact and JSON output stable.

### Changed

- `rk create sprint` now scaffolds planning prompts instead of a generic test
  checkbox, mirrors `--after` dependencies into `## Dependencies`, and warns
  when dependency chaining is configured off.
- `rk init` writes `chaining.enabled: true` explicitly for newly initialized
  repos while legacy configs keep the schema default.
- Release preflight now accepts token-style Git credential usernames after
  verifying the active GitHub account and push permission.

## [1.26.0] - 2026-05-21

Retrospective hardening: preconditions are checked before the first side
effect, and side effects are bound to the transaction that records them — so
RepoKernel can be pointed at an unattended agent fleet and left alone.

### Breaking

- `rk run` on an epic with **zero runnable sprints** now exits non-zero
  (`EXIT_BLOCKED`, halt reason `NO_RUNNABLE_SPRINT`) instead of `0`. The exit
  code previously conflated "nothing could run" with "epic already complete";
  `EPIC_COMPLETED` still exits `0`.
- `rk status --json`, `rk validate --json`, and `rk registry --json` now carry
  a `summary` object — `{ maxSeverity, findingCounts: { P0, P1, P2, P3 }, total }`
  — alongside their existing fields.

### Added

- `rk run --preflight` — a read-only pre-flight gate that probes epic status,
  runnable sprints, agent trust, lane placement, queue position, dependency
  readiness, and path-scope coverage, then exits non-zero on any failure.
  `rk run --dry-run` renders the same report (informational, exit `0`).
- `rk start --worktree` / `--no-worktree` and a new `start.worktree` config
  (`auto` | `always` | `never`, default `auto`) — `rk start` can acquire an
  isolated sprint worktree, gated by execution-environment ownership.
- `--no-commit` on `rk close`, `rk ship`, `rk epic close`, and `rk epic ship`.

### Changed

- `rk close`, `rk ship`, and `rk epic close` now auto-commit the `.repokernel/`
  state they mutate (previously printed a `git add` hint); `--no-commit`
  restores the hint. The lifecycle command owns the commit of the state it
  wrote — uniform across the manual and autonomous run paths.
- The sprint diff-scope gate exempts RepoKernel-owned state files: the
  lifecycle legitimately writes sibling sprint, review, and queue files during
  a run, and they are no longer gated against the user's `allowed_paths`.
- `rk create sprint` defaults a common parent directory into `allowed_paths`
  when every entry is a concrete file, so a sprint can split a file without
  tripping `OUT_OF_SCOPE_PATH`.
- The agent trust check runs before any worktree, run record, or lane claim is
  created, rather than deep inside the run loop.
- Plan-state writes (sprint/review frontmatter, registry refresh) are
  serialized under operational locks shared across worktrees of a clone.

### Fixed

- A failed `rk run` self-cleans its acquired worktrees instead of leaving
  orphans for `rk validate` to flag.
- `rk fix --apply` rejects a non-TTY stdin without `--yes` (exit `EXIT_USAGE`)
  instead of reading piped data as a y/n answer.
- `rk run` autonomous-disabled and overlap-disabled error hints render real
  newlines instead of a literal `\n`.
- The `NOT_HEAD_OF_QUEUE` message names the lane and points at
  `rk run --dry-run`.

## [1.25.1] - 2026-05-20

### Fixed

- **`rk wave claim` no longer fails on every project that has a `planned` sprint.** With no selector, the default set includes planned sprints (valid future work); they were being reported as `unclaimable`, forcing a non-zero exit and releasing every acquired claim. The unclaimable report is now restricted to an explicit selector — a planned sprint in the default set is simply skipped, not a failure.
- **Evidence hash chain: imported entries are inert.** `verifyEvidenceChain` and `previousEvidenceHash` now run the chain `executed → executed`, skipping non-executed entries entirely. A hand-inserted `imported` entry can no longer supply an attacker-chosen anchor for the next executed entry. The chain detects naive tampering (a flipped field with a stale hash) and single-entry hash edits; it is integrity-not-authenticity — a full cascade rewrite is not detectable without a signing key, and the code says so.
- **Checks cache: post-run dirty re-check.** `runConfiguredChecksFromConfigCached` re-checks the worktree after the checks run; if the tree went dirty mid-run, the result is returned to the caller but **not** written to cache — closing the window where a later clean run at the same HEAD got a stale pass.
- **`rk next --claim` re-verifies status under the claim.** After acquiring the claim file, the project is reloaded and the sprint's status confirmed still claimable; if another process started/shipped/cancelled it between resolution and claim, the claim is released and the change reported instead of leaking.
- **Internal `git` invocations neutralize `core.hooksPath`.** Every `git()` tooling call now passes `-c core.hooksPath=/dev/null` (`NUL` on Windows). `GIT_CONFIG_NOSYSTEM` only blocks `/etc/gitconfig`; a hostile repo could still set `core.hooksPath` in its tracked `.git/config` and run a tree-shipped hook on `git commit` / `git checkout`. That path is now closed.
- **Checks cache: cached `phases` are shape-validated.** `readChecksCache` validates each cached phase element (`phase`/`command`/`ok`/`code`) instead of a blind `as` cast, so an older or malformed cache file degrades to "no phases" rather than surfacing `undefined.phase` downstream.
- `realpathGuard` symlink-escape loop reverses a copy of the ancestor tail rather than mutating it in place.

### Changed

- `rk sprint normalize --json` and `rk warnings baseline --json` now emit the standard `{ ok, data, warnings, next_actions }` envelope, consistent with the other 1.25.0 commands. (`rk doctor --json` keeps its own `{ schemaVersion, ok, problems }` contract.)
- `rk wave --parallel-plan` is documented as a deprecated alias of the canonical `rk wave plan` subcommand; both remain functional.
- Warning-baseline `expires` is documented as a UTC calendar date — the baseline stays active through the whole of its `expires` day in UTC.
- `rk review-evidence --command` records an explicit comment that the command is user-typed CLI input and therefore not routed through the `checks_cmd` trust gate (consistent with the `checksCmd` override path); the env is still scrubbed by the spawn chokepoint.

### Tests

- New `test/evidenceChain.test.ts` — 5 cases covering hash-chain tamper rejection (naive field tamper, single-entry hash rewrite, imported-entry inertness, missing `evidence_hash`).
- New `test/warningBaselineExpiry.test.ts` — 3 cases covering baseline expiry: unexpired suppresses, expired returns the finding to the exit set, active through the whole UTC expiry day.

## [1.25.0] - 2026-05-20

### Breaking

- `rk review-evidence <id> --command ...` now executes the command itself and records measured evidence. The legacy `--exit-code` path is import-only evidence and no longer satisfies review gates.
- Sprint path policy no longer treats broad RepoKernel control files as implicitly generated write surfaces. Lifecycle-owned metadata writes remain allowed through lifecycle commands, but worker output must stay inside allowed/generated/test paths.
- JSON output for newly hardened lifecycle surfaces uses explicit `{ ok, data|error, warnings, next_actions }` envelopes where the command was standardized in this release.

### Added

- Agent scheduler surfaces: `rk next --claim`, `rk wave plan`, `rk wave claim`, and `rk status --all-lanes --worktrees`.
- `rk sprint normalize` for generated path cleanup, inferred colocated test paths, review stubs, and schema-safe sprint defaults.
- `rk warnings baseline` plus validate-time warning baseline suppression with owner and expiry metadata.
- `rk doctor --agent-env` diagnostics for package manager, install state, scripts policy, runtime versions, git identity, remotes, and upstream state.

### Fixed

- Gates and review flows now inspect committed, staged, unstaged, and untracked files, including both sides of renames.
- Configured checks cache is bypassed on dirty worktrees and keyed by profile, check definition, timeout, and `HEAD`.
- Phased checks (`automation.checksPhases`) now require the same `checks_cmd` trust grant as `checksCmd`.
- Review gates verify chained evidence hashes, reject imported proof as gate-satisfying evidence, and evaluate non-empty built-in rules.
- Wave and next claim flows now avoid partial live-claim leaks when a claim cannot be completed.

## [1.24.1] - 2026-05-19

### Documentation

- **`docs/trust.md`** — the reference page `docsUrl(TRUST_DENIED)` / `docsUrl(TRUST_FILE_*)` has been linking to since 1.18.1 finally exists. 179 lines: file format, what-needs-a-grant table, worktree inheritance (1.19.0), error kinds with remediations, recipes (first-run audit, check, grant/revoke, list, CI), spawn-policy chokepoint, sensitive-env catalog, scope clarifications.
- **`packages/cli/plugin/skills/repokernel/SKILL.md`** documents the 1.20.0–1.24.0 surfaces an agent operating the repo actually needs to see: target-aware gates (`--target-scope`), queue cascade (`--cascade-dependents`), parallel-plan wave (`--parallel-plan`), phased checks (`automation.checksPhases`), `automation.reviewer` precedence, `automation.binary` self-check, generated_paths in diff-paths, trust error kinds in stop-conditions.
- **`packages/cli/plugin/skills/repokernel/reference/cheatsheet.md`** — new commands wired into lifecycle / plan tables, new Trust section, config table covers the 1.23.0 fields alongside the legacy `defaultReviewer` / `checksCmd`.

## [1.24.0] - 2026-05-19

### Added

- **`planParallelWaves(graph, opts)`** in `@repokernel/core`. Greedy scheduler that groups runnable sprints into waves where (a) no sprint depends on another sprint in the same wave and (b) no two sprints share overlapping `allowed_paths`. Deterministic (stable sort by sprint id), reports unschedulable sprints in `skipped` with a reason. Dependency safety: a sprint whose dep ships in the same wave gets pushed to the next wave (deps must land in a strictly prior wave). Production feedback item #9.
- **`rk wave --parallel-plan [SELECTOR]`** (`packages/cli/src/commands/waveParallel.ts`). Thin CLI over `planParallelWaves`. Accepts mixed selectors: `S-NNN`, `S-NNN..S-NNN`, `E-NNN`, `E-NNN..E-NNN`, comma-separated; with no selector, plans every queued / planned sprint. Pure read; never mutates state. `--json` emits the plan envelope; without it, a human-readable summary.
- **Sprint selectors in `rk wave`.** The `wave [selector]` argument is now optional (required only without `--parallel-plan`). Sprint ranges live alongside the existing epic ranges. Production feedback item #10.
- **`acquirePathLocks(paths, opRoot)` / `withPathLocks`** (`packages/cli/src/lifecycle/pathLocks.ts`). Per-path file locks layered on the existing `acquireLock` primitive. Lock name is the 16-hex-char SHA-256 of the normalized path so glob siblings collapse to the same scope. Acquisition is all-or-nothing with sorted-path ordering (no AB/BA deadlock). The safety net for `rk run --worktree` once that orchestrator ships.

### Deferred

The plan's full `rk run --worktree --branch` orchestrator (base-SHA validation, branch + worktree creation, path-lock acquisition, agent invocation, close handoff) is tracked separately — it's a ~300-line state machine on top of the primitives shipped here. `planParallelWaves` + `acquirePathLocks` are the building blocks; orchestrating them inside one command is the next minor.

## [1.23.0] - 2026-05-19

### Added

- **`automation.reviewer` config field.** Optional explicit identity for the reviewer field stamped onto every review stub. Falls back to `automation.defaultReviewer` when unset. `effectiveReviewer(automation)` is the single source of truth; six call sites route through it (`reviewCreate`, `reviewReconcile`, `reviewAllocate`, `lifecycle` start, `run`, `create`). Production feedback item #12.
- **`automation.checksPhases` config field.** Per-phase alternative to flat `automation.checksCmd`: `{ check?, typecheck?, build?, test? }`. `runConfiguredChecksFromConfig` runs each configured phase in `check → typecheck → build → test` order, stops at the first failure, and reports per-phase pass/fail in `ChecksOutcome.phases`. `checksCmd` and `checksPhases` are mutually exclusive at config-load time. Production feedback item #17.
- **`automation.binary` config field.** Optional expected path (or PATH-resolvable name) for the running `rk` binary. `rk doctor` resolves `rk` via `which` (POSIX) or `where` (Windows) and surfaces a mismatch as `rk binary does not match automation.binary`. Catches the multi-install case where `pnpm link --global` and `npm i -g` disagree, or where a stale dist/ shadows the canonical install. Production feedback item #16.

### Migration

- All three fields are additive and optional. Existing configs continue to load unchanged.
- Projects that want a specific reviewer (e.g. `codex`) on every fresh review should set `automation.reviewer: codex`. The legacy `defaultReviewer` field remains the fallback so older configs keep working.

### Deferred

The plan's `jsonEnvelope` middleware (every `--json` command emitting pure JSON on stdout with logs on stderr) and the `index.ts → registers/` extraction need a careful sweep of every `--json` command's output discipline; tracked for a follow-on minor. `rk status --brief next_epic`/`active_sprints`/`queue_head_epic` rework also tracked separately.

## [1.22.0] - 2026-05-19

### Added

- **`diff-paths` accepts `allowed_paths ∪ generated_paths`.** Sprints that touch declared generated files (e.g. `.repokernel/registry.json`) no longer have to widen `allowed_paths` to include metadata — `validateChangedFilesForSprint` checks the union. The suggestion message names both surfaces. Production feedback item #5.
- **Epic-aware finding filter in `resolveNextRunnableSprint`.** When `--epic E-NNN` is set, a P0/P1 finding rooted in a *different* epic no longer blocks resolution of the target epic's next runnable sprint. `findingAppliesToLane` is augmented with `findingAppliesToEpic` that walks the sprint/review/epic linkage. Findings without an epic dimension (queue / lane / config / global) remain applicable.

### Migration

- Repos previously widening `allowed_paths` to cover metadata paths can revert once on 1.22.0 — `generated_paths` carries the surface alone.
- `rk next --epic E-NNN` may newly succeed on lanes where a sibling epic carries a P0 finding. This is the intended behavior change.

### Deferred

The plan's `rk scope-check`, `rk block`, bounded-concurrency parser, and `rk next` triple-split (`dependency_runnable` / `lane_startable` / `start_blocked_by_queue`) are tracked for a follow-on minor. They require introducing a new sprint status (`blocked`), a context-packet path heuristic, and a 700-line refactor of `commands/next.ts` respectively — none of which fit in 1.22.0 without compromising elegance.

## [1.21.0] - 2026-05-19

### Added

- **NUL-delimited git porcelain parsing.** `gitPorcelainV1Z(cwd)` and `gitDiffNameOnlyZ(cwd, range)` in `packages/cli/src/lifecycle/gitPorcelain.ts` consume `git status --porcelain=v1 -z` and `git diff --name-only -z`. Filenames with newlines, quotes, spaces, or backslashes round-trip intact; rename/copy records carry `from` + `path` tokens. `lifecycle/git.ts`'s `isWorkingTreeClean`, `getDirtyFiles`, and `changedFilesSince` route through them — the previous newline-split was lossy on POSIX-legal filenames with embedded newlines.
- **`assertContainsRealpath(cwd, target)`.** `packages/core/src/schemas/realpathGuard.ts`. Walks the target's ancestors until one exists, realpaths it, asserts the resolved path is still inside `cwd`'s realpath. The `safeRepoPath` lexical check catches `..` traversal at the string level; this is the runtime defense against symlinks like `epics -> /tmp/outside`. Pure FS, no subprocess.
- **`safeRepoPathRealpath(cwd, rel)`.** Async variant of `safeRepoPath` that runs the lexical fast-path then `assertContainsRealpath`. Returns the canonical absolute path on success. Use at any write site that takes a repo-relative path derived from config or frontmatter.
- **Lock nonce.** `acquireLock` writes a `crypto.randomUUID` nonce into the lock content; release reads the file and only `unlink`s when the nonce matches. Closes the race where a stale-cleanup cycle between acquirer A's stall and acquirer B's new ownership could have A's release delete B's lock.

### Migration

- Existing lock files (without `nonce`) are removable on the stale check but never matched on release. Worst case: one extra stale-cleanup cycle after upgrade.
- `safeRepoPath` semantics unchanged; new callers wanting symlink-escape defense should use `safeRepoPathRealpath` (async). Existing call sites continue to work.
- `gitPorcelainV1Z` / `gitDiffNameOnlyZ` are additive. `lifecycle/git.ts` consumers see no API change — return shapes are identical to the previous newline-split implementation.

## [1.20.0] - 2026-05-19

### Added

- **Target-aware lifecycle validation.** `rk gates <id>` now validates in the target sprint's frame of reference by default — a queued downstream dependent waiting on this sprint to ship does NOT poison the close path. The new `--target-scope global` flag restores the unfiltered surface for operators investigating registry hygiene. `findingAppliesToTarget` / `validateForTarget` landed in `@repokernel/core/validator/targetScoped.ts`; the duplicate `findingAppliesToSprint` in `commands/lifecycle.ts` is now a thin alias over the core export.
- **`rk queue remove --cascade-dependents`.** Removes the transitive dependent closure (queued / planned / pending sprints) of the target sprint atomically. `transitiveDependents(graph, root)` (new in core) walks `depends_on` / `blocked_by`. All removals run in one lifecycle scope; if the post-mutation registry introduces a new blocking finding, the entire transaction aborts via the journal and the queue is byte-identical to before the call. Without `--cascade-dependents`, the command refuses up-front and names the dependents instead of mutating then erroring.
- **`TaskAliasSchema` in `@repokernel/core`.** Strict Zod schema for the task alias file shape with `parseTaskAlias(data, filename)` that catches schema drift and filename-vs-id mismatch. CLI `readTaskAlias` / `listTaskAliases` parse through it; malformed JSON or schema-invalid aliases raise `INVALID_FRONTMATTER` with the file path. The CLI's local `TaskAlias` interface is now a re-export of the core type.
- **Review evidence carries an optional `transitional` flag.** `CommandEvidence` and `EvidenceInput` gain `transitional?: boolean`. New `partitionCommandEvidence` splits the flat array into `{ blocking_failures, transitional_failures }`. Verdicts flow from blocking failures only — a validator that goes red because a queued dependent is still waiting on this very sprint to ship records as transitional and does not block the verdict.
- **`SynthesizeOptions.reviewRequired`.** `synthesizeTaskState` accepts `reviewRequired: false` so `rk hotfix` renders the sprint with the right value on the first write; the post-synthesis `mutateSprintFrontmatter` is gone.

### Changed

- **`runReviewCreateCommand` runs inside one `withLifecycleScope`.** Allocation and the rich scaffold write share a single journal entry; the scaffold goes through `ambientJournalWrite` (overwriting the minimal stub `allocateReviewIds` produces). The previous flow allocated under journal but wrote the scaffold via plain `writeFile`, leaving an opening for a half-written file on crash.
- **`runReviewReconcileCommand` is one transaction.** Allocations, sprint mutations, and `tx.refreshRegistry()` all happen inside a single `withLifecycleScope` so a mid-loop crash leaves one pending journal entry `rk recover` can replay.

### Migration

- Existing repos with `command_evidence` arrays parse unchanged; entries without `transitional` default to blocking. No migration needed.
- `TaskAlias` consumers should import from `@repokernel/core` directly; the CLI re-export remains for one minor.
- `rk gates` default behavior is more permissive (target-scoped) than before; automations relying on global registry-hygiene checks via `rk gates` should switch to `rk gates --target-scope global` or use `rk validate` directly.
- `rk queue remove` against a sprint with queued dependents refuses by default. Pass `--cascade-dependents` to remove the closure.

## [1.19.0] - 2026-05-19

### Added

- **Tooling chokepoint for `git` / `gh`.** `git()` and `gh()` helpers in
  `packages/cli/src/lifecycle/gitExec.ts` route every internal `git`/`gh`
  subprocess through `spawnPolicy.toolingExecFile`. The full `process.env` no
  longer reaches `git commit`/`git checkout`/`gh` invocations: only
  `DEFAULT_SPAWN_ENV_ALLOWLIST` plus `GIT_TOOLING_ENV_ALLOWLIST` (or `gh`'s
  small set of `GH_TOKEN`/`GITHUB_*` keys) flow through. `GIT_CONFIG_NOSYSTEM=1`,
  `GIT_OPTIONAL_LOCKS=0`, and `GIT_TERMINAL_PROMPT=0` are forced for every
  tooling call so hostile repo-local `.git/config` cannot leak secrets through
  hooks or fsmonitor.
- **Worktree trust inheritance.** `controlRepoForWorktree(cwd)` reads the
  `.git` pointer file and resolves the host repo path; `repoGrantForAny(cwds)`
  looks up the first explicit grant across a candidate list. The spawn-gate
  helpers (`assertChecksCmdTrusted`, `assertAgentTrusted`,
  `resolveTrustedReviewer`) accept a `fallbackCwd` and `trustCandidatesForCwd`
  computes the worktree → host candidate list. Result: a grant on the host
  repo flows through to its worktrees without manual re-grant.
- **Dedicated trust error kinds.** `TRUST_FILE_INVALID`,
  `TRUST_FILE_UNREADABLE`, and `TRUST_FILE_VERSION_UNSUPPORTED` join
  `RepoKernelErrorKind` so downstream code branches on the right concept
  (trust file vs project config) and the `docsUrl(...)` hints land on the
  right anchor.
- **Reviewer scope in `rk trust check`.** `evaluateRepo(config, grant, { epics })`
  now reports a `'reviewer'` violation for every panel reviewer id declared
  in epic frontmatter that has no grant in the user-local trust file.
  `rk trust check` walks epics and surfaces those violations alongside the
  config-level ones — a clean exit from `check` now means `rk review` will
  not later hit `TRUST_DENIED` for a reviewer.
- **Shared sentinel parser** (`lifecycle/sentinel.ts`). Both the agent runner
  and the panel reviewer flow extract the `REPOKERNEL_RESULT_*` payload
  through one function with one cap, replacing two near-duplicate copies.

### Changed

- **`runReviewPanel` surfaces reviewer-side errors.** A crashing reviewer,
  malformed sentinel, output-limit hit, timeout, or trust-grant lookup
  failure now records a non-empty `error` string on the `ReviewerRunResult`
  and the persisted panel run schema. The previous behavior — a bare
  `catch {}` that swallowed every error and resolved to `failure_verdict`
  silently — made misbehaving reviewers indistinguishable from clean
  failures.
- **Trust evaluator return types are discriminated unions.**
  `evaluateChecksCmdGrant` returns `ChecksCmdGrantResult`,
  `evaluateAgentGrant` returns `AgentGrantEvaluation`, and
  `evaluateReviewerGrant` returns `ReviewerGrantResult` — all proper
  `{ allowed: true } | { allowed: false; reason }` shapes. Callers reading
  `result.reason` on the denied branch are now type-safe.
- **Trust loader is stricter.** YAML parses with `{ strict: true, maxAliasCount: 100 }`,
  the trust file is capped at 256 KiB, reserved repo keys (`__proto__`,
  `constructor`, `prototype`) are rejected, top-level non-mapping values are
  rejected, and `realpath` failures with `ENOENT` raise `TRUST_DENIED`
  instead of silently falling back to a non-canonical path.
- **`EMPTY_REPO_GRANT` / `EMPTY_USER_TRUST` are deep-frozen** at module load
  so a caller can never mutate the shared sentinel returned on a trust-lookup
  miss.
- **`DEFAULT_SPAWN_ENV_ALLOWLIST` is frozen** with `Object.freeze` so a cast
  cannot expand the allowlist at runtime.
- **`SIGTERM → SIGKILL` teardown is shared.** `killProcessTree` and
  `terminateWithGrace` live in `spawnPolicy.ts`; the duplicate
  SIGTERM-then-SIGKILL blocks in `checks.ts`, `external.ts`, and
  `reviewPanel.ts` are gone. Teardown is idempotent: `terminateWithGrace`
  returns a handle whose `cancel()` clears the SIGKILL timer when the child
  exits first (prevents an errant SIGKILL on a reused PID on Windows).
- **`withLifecycleTransaction` → `withLifecycleScope`.** The original name
  implied database-style atomicity that the function does not provide
  (no rollback, no compensation). The new name is honest about the
  contract: it is a logging + context wrapper that nested lifecycle
  primitives piggy-back on. The companion types (`LifecycleScope`,
  `LifecycleScopeInput`) follow the same rename. The deprecated
  alias is removed.
- **`mutateTrust` → `applyTrustGrant`** in `commands/trust.ts`. Same
  function, name aligned with the project's immutable-by-default style:
  the function accepts a pure `(grant) => grant` mutator and writes the
  resulting whole file once at the end.
- **Reviewer panel schemas are `.strict()`.** `PanelReviewerFinding`,
  `PanelReviewerRun`, `PanelPolicySnapshot`, `PanelRun`, and
  `ReviewPathsChecked` now reject unknown fields at parse time. A
  misbehaving reviewer can no longer inject arbitrary keys into stored
  review records.
- **Trust write paths use strict YAML.** `rk trust audit --apply` and
  `rk trust grant/revoke` pass `{ strict: true, maxAliasCount: 100 }` to
  `parseYaml`, matching the loader's invariant.
- **Sensitive env catalog grew.** `isSensitiveEnvName` now matches
  `_PASSWORD$`, `_PASSPHRASE$`, `_DSN$`, `_WEBHOOK_URL$`, plus prefixes for
  HuggingFace, Cohere, Mistral, Groq, Replicate, Perplexity, NPM, PyPI,
  Cargo, and Database_-style names.
- **Fixture helpers validate before write.** `seedTrustForCwd` now passes
  the constructed trust object through `UserLocalTrustSchema.parse` before
  writing, so fixture drift surfaces in the test that produced it instead
  of in a downstream assertion.

### Removed

- **`TRUST_PROMPT_REQUIRED` error kind** — declared in 1.18.0 but never
  thrown anywhere. Removed to keep the kind enum honest. Will be
  reintroduced when an interactive prompt flow lands.
- **Deprecated agent-env aliases.** `DEFAULT_AGENT_ENV_ALLOWLIST` and
  `buildAgentEnv` in `agents/external.ts` are gone — only consumer was
  `processHardening.test.ts`, which now imports `buildPolicyEnv` and
  `DEFAULT_SPAWN_ENV_ALLOWLIST` from `security/spawnPolicy.ts` directly.

### Migration

- Existing trust files at `~/.repokernel/trust.yaml` continue to load
  unchanged. The new error kinds replace `CONFIG_INVALID` /
  `CONFIG_FILE_UNREADABLE` on trust-file-specific failures — any code that
  switches on `err.kind === 'CONFIG_INVALID'` to route trust errors needs
  to also handle `TRUST_FILE_INVALID` / `TRUST_FILE_UNREADABLE` /
  `TRUST_FILE_VERSION_UNSUPPORTED`.
- Code calling `withLifecycleTransaction` must rename to
  `withLifecycleScope`. The function signature and runtime behavior are
  identical.
- Reviewer panel run records now carry an optional `error` string per
  reviewer. Existing serialized records without the field parse unchanged.

## [1.18.1] - 2026-05-18

### Added

- **User-local trust file.** A new `~/.repokernel/trust.yaml` (overridable via
  `REPOKERNEL_TRUST_FILE`) is the single grant authority for privileged
  actions a repo declares. Default is closed: a repo can no longer execute
  `automation.checksCmd`, request `envPassthrough` for an agent, or run a
  panel reviewer command unless the user has explicitly granted it.
- **`rk trust` command group.** `rk trust list | audit [path] | audit --apply
  | check | grant <scope> [key] | revoke <scope> [key]` for managing grants.
  `rk trust audit` emits the YAML fragment a repo needs (plus a note listing
  panel reviewer ids that still need manual entry); `rk trust check` returns
  exit 1 with a one-line hint when grants are missing.
- **Spawn-policy chokepoint.** All privileged process spawns now route
  through `packages/cli/src/security/spawnPolicy.ts`, which constructs the
  child environment from an allowlist plus trust-granted passthrough (full
  `process.env` no longer inherits) and registers the child with the
  existing abort tracker.
- **Typed error codes.** `TRUST_DENIED`, `TRUST_PROMPT_REQUIRED`,
  `SECRET_SCAN_FAILED`, `INVALID_SENTINEL_OUTPUT` join `RepoKernelErrorKind`
  so callers can program against them.
- **Plugin session-start trust check.** The bundled plugin's
  `session-start.sh` runs `rk trust check` at session boot and surfaces a
  one-line hint in the agent context so trust gaps appear up front instead
  of mid-task.

### Changed

- **Sentinel JSON is strictly validated.** Agent and reviewer sentinel output
  goes through Zod schemas before any field reaches review frontmatter.
  Severity values outside `P0`..`P3` are rejected with
  `INVALID_SENTINEL_OUTPUT`. An agent can no longer inject arbitrary
  severities into review files.
- **Reviewer command lives in user-local trust.** Panel reviewers are
  identified in epic frontmatter by `id` only; the executable, args, env
  passthrough, and timeout come from `~/.repokernel/trust.yaml` keyed by
  `(repo, reviewer-id)`. Trust failure for one reviewer maps to that
  reviewer's `failure_verdict` rather than aborting the whole panel.
- **Secret scanner fails closed.** Any unrecoverable git error (corrupt
  repo, missing binary, oversized diff) raises `SECRET_SCAN_FAILED` and
  aborts the commit instead of silently treating the diff as empty.
  `maxBuffer` is raised to 16 MB; stderr is sliced to 200 bytes; the
  command-line string is never echoed back to the user.
- **Configured-checks env is restricted.** `automation.checksCmd` spawns
  through the policy chokepoint with the default env allowlist (PATH, HOME,
  SHELL, TERM, TMPDIR, CI, …) plus user-granted passthrough. API keys,
  cloud credentials, and other secrets do not flow into the checks command
  unless the user has explicitly granted them.

### Migration

- Repos that currently set `automation.checksCmd`, declare an `envPassthrough`
  for any agent, or use panel reviewers will see `TRUST_DENIED` on the first
  invocation after upgrade unless trust grants are seeded.
- One-shot migration: `rk trust audit /path/to/repo > ~/.repokernel/trust.yaml`
  (or `rk trust audit --apply /path/to/repo` to merge into the existing
  trust file). Review the emitted grant before accepting.
- Headless / CI: set `REPOKERNEL_TRUST_FILE=/path/to/pre-approved.yaml` in
  the runtime environment; the loader prefers that path over the default.
- Existing reviewers: epic frontmatter `command` / `args` / `env_passthrough`
  fields continue to parse for backward compatibility but are ignored at
  runtime — the user-local trust file's `reviewers.<id>` entry is
  authoritative. `rk trust audit` lists every reviewer id that needs a
  manual grant.

## [1.18.0] - 2026-05-18

### Added

- **Ceremony commands.** Added `rk ship <S-NNN>`, `rk epic ship <E-NNN>`,
  `rk gates <S-NNN>`, `rk plan <E-NNN> --create-sprint --enqueue`, and
  `rk wave <E-NNN[..E-NNN]>` so common review, validation, registry, and queue
  flows can run through one visible command.
- **Review command evidence.** Review frontmatter now records
  `command_evidence`, populated by `rk ship`, `rk gates`, and the new manual
  `rk review-evidence <S-NNN|R-NNN>` command.
- **Planned-work discovery.** `rk next --include-planned` can return the next
  dependency-unblocked planned sprint when the lane has nothing runnable.
- **Registry drift explanations.** `rk registry --check --explain` prints the
  first drift reason and suggests `rk registry --write`.

### Changed

- **Configurable review stubs.** `automation.defaultReviewer` controls the
  default `reviewer:` value for `rk review`, `rk review-create`,
  `rk review-allocate`, and `rk create review`.
- **Path discipline is louder.** `rk start`, `rk close`, `rk ship`, and
  `rk gates` print `allowed_paths` / `denied_paths` in the command output.
- **Bundled plugin docs and hooks know the new ceremony flow.** Skills,
  cheatsheets, command docs, and the post-tool hook now treat `rk ship` as a
  first-class shipping path.

## [1.17.0] - 2026-05-14

### Added

- **`rk reject` plugin docs and slash command metadata.** The bundled plugin now advertises all seven verbs, including `/rk-reject`.

### Changed

- **Registry schema v3 migration path.** `RegistrySchema` now accepts v2 registries and normalizes them to v3 so additive `tracker_index` adoption does not strand older generated files.

### Fixed

- **Rejection ADR writes are validated before persistence.** `rk reject` now rejects schema-invalid fields and unsafe/malformed regex patterns with `EXIT_USAGE` before touching `.repokernel/rejections.json`.
- **Tracker close failures are no longer hidden.** `rk reject --close` now requires `--ref`, reports unsupported tracker writes as a partial failure, and returns `EXIT_RUNTIME` when the local rejection was recorded but the tracker could not be updated.
- **Tracker-index merge safety.** Registry merges now surface same-ticket/different-epic collisions, prune tracker references during three-way delete reconciliation, and include tracker-index references in integrity checks.
- **CLI package tests build workspace core first.** Running `pnpm --filter repokernel test` no longer depends on a stale `@repokernel/core/dist`.

## [1.16.0] - 2026-05-06

### Added

- **Multi-file mutation journal.** RepoKernel now writes a transaction
  journal under `<git-common-dir>/repokernel/journal/` for every multi-file
  lifecycle command (`rk start`, `rk close`, `rk reopen`, `rk cancel`,
  `rk review`, `rk review-verdict`, `rk next sync`, plus the underlying
  primitives in `mutate.ts`, `sprintExtras.ts`, `sprintClaim.ts`,
  `laneState.ts`, `runState.ts`, `registry.ts`). Each operation produces
  `OP-<ulid>.pending.json` before any disk mutation and renames it to
  `OP-<ulid>.done.json` on commit. Inline `step.content` records the exact
  bytes the op intended to write so recovery is correct even for
  non-deterministic content (timestamps, runtime IDs).
- **`rk recover` journal replay.** `rk recover` now scans for pending
  journals and classifies each into one of `safe_replay`, `already_applied`,
  `diverged`, `unknown_schema`, `corrupt`. The default `--preview` lists
  findings; `--apply` replays safe ones, marks already-applied ones, and
  quarantines diverged or corrupt ones to
  `OP-<ulid>.unrecoverable.<ts>.<rand>.json`. Future schema versions are
  left untouched (so a newer rk can replay them).
- **`rk recover --journal-only`** skips worktrees / runs / lane-claim
  phases and only scans the journal directory.
- **`rk recover --dry-run`** alias for `--preview`.
- **`<opRoot>/recover.report.json`** structured report written after
  `--apply` listing every journal inspected, its classification, and the
  number of steps applied vs already applied.

### Changed

- The journal is **strictly local-clone**. It lives under
  `.git/repokernel/journal/`, is never tracked by git, and never travels
  through `git push`/`git fetch`/PR merges. Different clones have
  independent journals; same-clone worktrees share one journal directory.
  Cross-clone or post-merge "journal recovery" is not a feature — registry
  merge correctness (already covered by the merge driver) is the cross-clone
  story.
- Single-mutex `journal-write` lock now serializes every journaled state
  mutation across commands. This prevents two commands (`rk run` +
  `rk close`, `rk close` + `rk next sync`, etc.) from interleaving writes
  on shared files such as `registry.json`. Existing fine-grained locks
  (lane, sprint-claim, queue) remain in place and are acquired inside the
  journal-write lock.

## [1.15.1] - 2026-05-06

### Added

- **Preflight cache invalidation on mutations.** Lifecycle mutations that go
  through `refreshRegistry` (rk start, rk close, rk review-verdict, rk fix
  --apply, rk hotfix, rk run, rk init, etc.) and sprint-extras mutations
  (`rk sprint routing set/clear`, tracker / PR metadata writes) now
  invalidate `<opRoot>/preflight.json` so the next `rk preflight` re-scans
  rather than returning the pre-mutation snapshot. Closes the gap between
  the 60s TTL and the moment of state change.

### Changed

- **README merge-driver section** explicitly scopes determinism to per-clone
  installs and calls out hosted-web merges as out-of-scope. The `rk doctor`
  remediation path (verifies `.gitattributes` + the three
  `merge.repokernel-registry.*` git-config keys) is mentioned alongside the
  workflow. Tightens the marketing claim to match reality.
- **README skill section** clarifies that the "agent never edits
  `.repokernel/**`" claim is scoped to skill-using agents (enforced by the
  bundled `PreToolUse` hook); humans can still hand-edit, and `rk validate`
  / `rk fix --apply` re-derive invariants.

### Fixed

- Stale issues triaged: closed #39 (DUPLICATE_REVIEW_ID dead code, fixed in
  1.14.1), #28 (file:line on findings, fixed in 1.15.0), #23
  (`--from-tracker` on fastpath `rk run`, fixed in 1.15.0), #25
  (registry merge driver, shipped in 1.14.0).

## [1.15.0] - 2026-05-06

### Added

- **`rk preflight` — canonical session-scoped operational gate.** Replaces the
  per-command `rk team status --json` invocations that `/rk-next`, `/rk-run`,
  and `/rk-review` previously each ran. Preflight caches under
  `<opRoot>/preflight.json` (default 60s TTL); `--refresh` forces a re-scan;
  `--max-age <seconds>` tunes the budget. Plugin commands trust the cache.
- **`TeamStatusSchema.schemaVersion: 2`** — explicit version field on the
  `rk team status --json` output. Pre-1.14 captures still parse: both
  `schemaVersion` and `operational` are defaulted on the Zod schema.
- **`operational.collection_errors: string[]`** — surfaces failures from the
  `rk team status` worktree scan instead of silently collapsing them to "no
  leaks". A green operational dashboard from a broken collector is worse than
  no dashboard.
- **`pnpm release:advance-major` and `pnpm release:minor:advance-major`** for
  explicit `v1` floating-tag advancement. The default `pnpm release` no longer
  advances the major tag; floating-tag promotion is now a deliberate "I attest
  this is backwards-compatible" act of trust (see
  [docs/internals/release-policy.md](docs/internals/release-policy.md)).
- **JSON schema versioning policy** documented in
  [docs/internals/json-schemas.md](docs/internals/json-schemas.md).
- **Routing-as-sidecar design** captured in
  [docs/internals/routing-sidecar-design.md](docs/internals/routing-sidecar-design.md).
  Implementation deferred to 1.16.0 with a one-shot `rk migrate
  routing-to-sidecar` verb and dual-read deprecation cycle.

### Changed

- **GitHub release creation runs before npm publish** in
  `.github/workflows/publish.yml`. Release-create is cheap and revertible
  (`gh release delete`); npm publish is permanent. A missing CHANGELOG section
  or transient `gh` failure now aborts before the artifact ships to npm.
- **CHANGELOG release-notes extraction uses literal-string matching**
  (`awk index()`) instead of regex, and accepts both ASCII hyphen and em-dash
  separators. Missing sections fail loud (`::error::`) instead of silently
  shipping a generic `RepoKernel <tag>` body.
- **`rk run --from-tracker` requires explicit `--agent`.** Tracker import +
  ID allocation + alias write + agent dispatch is four side effects under one
  verb; the implicit default-agent dispatch was a foot-gun. Pass
  `--agent manual` for import-without-dispatch.
- **`mutateSprintRouting`** centralises routing merge/replace/clear semantics
  in `packages/cli/src/integrations/routingMetadata.ts`. The three
  `rk sprint routing` callers no longer spread `...readRouting(extras),
  ...routing` at the call site.
- **`rk sprint routing` no longer requires `loadProject` to succeed.** A
  lighter `locateSprintFile` walks `paths.sprints` and matches on frontmatter
  id, so a project with unrelated findings does not block routing edits on a
  healthy sprint.
- **`rk sprint routing clear` returns `prior_routing`** in JSON output and
  prints the cleared keys in text mode.
- **Plugin commands no longer each invoke `rk team status`.** The session-level
  preflight is described once in `SKILL.md`.
- **`rk doctor` `.gitattributes` check tokenises** instead of byte-matching the
  full line. A user adding `text eol=lf` no longer triggers a false-positive
  doctor failure.
- **README mechanism table** reads "Git merge driver (per-clone install) — ..."
  for scan-time honesty parity with the body.

### Fixed

- **`collectOperationalStatus`** no longer swallows worktree-scan failures
  with a bare catch. Errors surface via `operational.collection_errors`.
- **`--from-tracker` parses the ref before consuming stdin.** A malformed
  `--from-tracker bad-ref` no longer eats stdin from a one-shot pipe before
  failing with a usage error.
- **Tracker ticket title rendering** strips leading markdown structural
  characters to neutralise heading-injection from attacker-controlled tracker
  titles.
- **Synthesized epic frontmatter routes every tracker scalar through
  `yamlScalar`.** `tracker_assignee` previously bypassed `yamlScalar` in the
  null branch; YAML-edge strings (`"null"`, `"true"`, `"yes"`, leading `*`)
  are now safe by contract.
- **`rk team status` no longer double-counts corrupt run files** between
  `operational.corrupt_run_files` and `bottlenecks`.
- **`rk validate` regex compile** hoisted out of the inner `findIndex`. ReDoS-
  safe (entityId escaped); compiles once per finding instead of once per
  finding × line.
- **Release script preflight** asserts CHANGELOG has either an `[1.15.0] - 2026-05-06`
  block or a literal `## [<next>] - YYYY-MM-DD` heading before the version
  bump. Missing notes abort before any mutation.
- **Release script post-commit recovery** prints exact recovery commands when
  `git push` fails after the local release commit and tag are created.
- **`docsTruth` test** no longer reads `git tag --list` (passes vacuously on
  shallow CI clones). Tag/CHANGELOG parity moved to `scripts/release.sh`
  preflight.

### Schema

- **TeamStatusSchema v2.** New `schemaVersion: literal(2).default(2)` field;
  new `operational.collection_errors: string[]` field. Backwards-compatible:
  pre-1.14 captures and v1 captures parse via Zod defaults.
- **Preflight cache schema v1.** `<opRoot>/preflight.json` carries
  `schemaVersion: 1`. Mismatched versions are rejected and trigger a re-scan.

## [1.14.1] - 2026-05-06

Brutal review fixes for the v2 merge-safety story. Three correctness bugs in
the registry merge primitives (sticky `health.blocked`, delete-vs-modify
resurrection, cross-sprint queue id borrow) plus an inverted `execution_strategy`
tiebreak made the marketed merge-safety guarantees unreliable in long-running
projects. Also reorganises the v2 register module by feature, hardens the gh
bridge against PR-body leakage in error paths, and reintroduces the deprecated
`parallel.stallThresholdMs` / `parallel.stallPollIntervalMs` config keys via the
existing `KNOWN_DEPRECATED_FIELDS` shim so 1.13 → 1.14 upgrades no longer fail
strict-schema validation.

### Fixed

- **Registry merge `health.blocked` no longer becomes a sticky bit.** Previously
  `mergeRegistries` OR'd `local.health.blocked || remote.health.blocked || ...`,
  which made the bit monotonically true and broke the documented "regenerate
  from entity files" recovery path. The new implementation only carries an input
  `blocked: true` forward when that side STILL has findings that justify it, so
  custom-threshold P2 findings remain blocked while stale poisoning clears.
- **Three-way merge driver no longer resurrects deleted entities on
  delete-vs-modify conflicts.** `mergeRegistriesThreeWay` now drops the
  modified side too when emitting a `delete_modify` conflict, so the merged
  registry honors the deletion semantically rather than silently reviving the
  entity in the registry payload while reporting a conflict in the sidechannel.
- **`mergeQueueSlots` no longer produces duplicate slot ids.** Cross-sprint slot
  id reuse on diverged branches (e.g. local `Q-001/S-1` + remote `Q-001/S-2`)
  used to collapse to two slots both with `id: Q-001`. The merge now detects
  the collision, surfaces a `queue_id_collision` MergeConflict, renames the
  loser deterministically, and `checkRegistryIntegrity` gained a new
  `queue_duplicate_slot_id` rule.
- **`epic.execution_strategy` precedence inverted to favour `sequential`.** The
  generic `resolveOptionalDivergent` lex-min tiebreak made `parallel` always win
  on conflict (`'p' < 's'`). It now uses an explicit conservative-by-default
  precedence map so `sequential` wins, mirroring `parallel_limit`'s pick-the-
  smaller behaviour.
- **`sameEntry` now uses `node:util.isDeepStrictEqual`** instead of raw
  `JSON.stringify`. Logically-equal entities with different key insertion
  orders no longer produce false `delete_modify` conflicts.
- **`pickProject` composite key uses `JSON.stringify({id, name})`** so the tie
  is injective for any string values; the prior NUL-separator scheme was still
  collidable for pathological inputs.
- **`resolveOptionalDivergent` requires an explicit `compare` callback** so
  callers cannot accidentally fall back to lex-min for a domain-specific enum.
- **`sprintExtras` lock key is now SHA-256 of the canonicalised path.** The
  previous `/`→`_` sanitiser produced demonstrable collisions on conventional
  monorepo paths (`/a/b/c.md` vs `/a-b-c.md`); the canonicalisation also
  serialises symlinked-cwd vs absolute-path callers under the same lock.
- **`mutateSprintExtras` collapses the prior double-read.** `mutateSprintFrontmatter`
  now accepts a transformer function so the extras helper does a single
  read-parse-write under the lock instead of reading the file twice.
- **`runTrackerLinkCommand` validates the `--url` separately from
  `makeInitialMetadata`.** The previous code conflated URL-validation failures
  with any other schema rejection, leading to misleading "invalid issue URL"
  errors when the underlying problem was something else. Invalid provider and
  invalid issueId now both return `EXIT_USAGE` (previously `EXIT_FINDINGS` for
  invalid provider — asymmetric and surprising for wrapper scripts).
- **gh CLI error scrubbing now strips multi-line `Command failed:` prefixes**
  in both `integrations/github/client.ts` and `trackers/gh.ts`. The prior
  regex used `.*?` which does not match `\n` in JS, so multi-line PR/comment
  bodies leaked from line 2 onward into surfaced reasons.
- **`parseGhRef` regex now allows `_`-leading repository names** like
  `_dotfiles` / `_site` (GitHub permits these).
- **`gh transition` accepted-states are now data-driven** via a `Record` map
  instead of an inline if/else chain.

### Added

- `gh` env allowlist gained `LOCALAPPDATA`, `HOMEDRIVE`, `HOMEPATH`, `LANG`,
  `LC_ALL`, `TMPDIR` / `TMP` / `TEMP`, `NODE_EXTRA_CA_CERTS`, `CURL_CA_BUNDLE`,
  `REQUESTS_CA_BUNDLE`, `ALL_PROXY`, `GH_NO_UPDATE_NOTIFIER`, `GH_PAGER`. Closes
  the silent-auth-failure on Windows-LOCALAPPDATA configurations and the
  unicode-mojibake on non-ASCII issue titles.
- `parallel.stallThresholdMs` and `parallel.stallPollIntervalMs` are now
  declared in `KNOWN_DEPRECATED_FIELDS` so existing 1.13 configs load with a
  P3 deprecation finding instead of failing strict-schema validation.
- New `MergeConflictKind`: `queue_id_collision`. New
  `RegistryIntegrityIssue` kind: `queue_duplicate_slot_id`.
- New tests covering: blocked-bit clearing path, sequential-wins precedence,
  delete-vs-modify registry-state assertions, cross-sprint queue id borrow,
  invalid URL scheme rejection, exit-code symmetry on invalid input.

### Changed

- `registers/v2.ts` split into `registers/{team,tracker,pr,registryMergeDriver}.ts`
  by feature axis, matching the existing `registers/{create,lifecycle}.ts`
  convention. The "v2" filename was a chronological dumping ground; nothing
  about it cohered semantically.

## [1.14.0] - 2026-05-05

### Added

- Team-mode v2 surface: `rk team status`, registry merge driver, tracker write bridge, PR bridge, and advanced parallel dispatch primitives.

### Changed

- README repositioned around local-first multi-agent coordination and merge-safe state.

## [1.13.3] - 2026-05-01

### Fixed

- Resolved four open DomicileVault rk-issues across validation, next, review, and close flows.

## [1.13.2] - 2026-05-01

### Fixed

- Fixed strict-null TypeScript regressions in extended fix and recover tests after the crash-recovery coverage pass.

### Documentation

- Added the crash-recovery journal architecture document and linked it to issue #38.

## [1.13.1] - 2026-04-30

### Added

- `rk queue remove` and `rk reopen` support for cancelled sprints returning to planned work.

## [1.13.0] - 2026-04-30

Tracker-friendly quick wins. Three independent additions designed to make
RepoKernel usable on repos that already have an external tracker
(JIRA / Linear / GitHub Issues) without forcing team-wide adoption: a
read-only tracker bridge, a custom branch-naming pattern, and an official
GitHub Action that runs `rk validate` as a CI gate. No SaaS, no daemon,
no Jira-clone. Solo founder ICP holds; this is TAM expansion, not pivot.

### Added

- **`rk create epic --from-tracker <source>:<ref>`** — pulls title,
  description, labels, assignee, and URL from JIRA Cloud / Linear /
  GitHub Issues into the new epic's frontmatter. Forms:
  `gh:owner/repo#NNN`, `jira:KEY-NN`, `linear:ABC-NN`. Linkage stored
  under existing `extras` field (no schema change) at
  `extras.external_id`, `extras.tracker_source`, `extras.tracker_url`,
  `extras.tracker_labels`, `extras.tracker_assignee`. Auth via env vars
  (`JIRA_BASE_URL` + `JIRA_EMAIL` + `JIRA_API_TOKEN`,
  `LINEAR_API_KEY`) or `gh` CLI. Read-only ingest: offline / 401 / 404
  / 5s timeout / missing creds emit a stderr warning and fail closed
  before any disk write; `--allow-tracker-fallback` opts into creating
  a plain epic from the user-provided fallback title. Tracker bodies are
  normalized, capped, and written as fenced external context, not as
  agent-facing instructions.
  Network call runs before ID counter advance, so failure does not
  skip an `E-NNN` slot. Adapter pattern at
  `packages/cli/src/trackers/` mirrors the agent registry shape;
  single dispatch via `getTrackerAdapter`.
- **Custom worktree branch patterns** — `worktrees.epicBranchPattern`
  and `worktrees.sprintBranchPattern` explicitly override the default
  `${branchPrefix}epic/${epicId}` and
  `${branchPrefix}sprint/${epicId}/${sprintId}` naming.
  `worktrees.branchPattern` remains as shorthand: without `{sprintId}`
  it applies to epic branches; with `{sprintId}` it applies to sprint
  branches. Tokens (v1.13): `{branchPrefix}`, `{epicId}`,
  `{sprintId}`. Reserved for v1.14 (rejected at render with a clear
  error): `{ticket}`, `{slug}`. Config load validates both patterns and
  representative rendered Git refs, including `branchPrefix`, dot
  components, `.lock` components, and epic/sprint ref-path collisions.
  When custom patterns are unset, current default behavior is
  byte-identical.
- **`xantorres/repokernel/.github/actions/rk-validate@v1.13.0`** —
  composite GitHub Action that runs `rk validate --json` as a PR
  gate. Inputs: `fail-on` (default `P0,P1`), `working-directory`,
  `version` (default `latest`, recommended pin), `json-artifact`,
  `comment-on-pr`. Outputs: `exit-code`, `findings-json`. Posts a
  sticky PR comment with severity counts and the first 25 findings;
  emits inline `::error file=...,line=...::message` annotations;
  uploads JSON findings as a workflow artifact (14-day retention).
  Skips gracefully (neutral exit `0`) when
  `repokernel.config.yaml` is absent so the action can be added to
  org-wide reusable workflows without blocking unadopted repos.
  Treats `EXIT_RUNTIME` (`2`) as a failed action with stderr surfaced,
  while still uploading/commenting on findings breaches before the
  final failing step. Workflow annotations escape GitHub command
  metacharacters, PR comments read `rk-findings.json` through a
  workspace-confined env path, and the smoke workflow installs the
  locally packed CLI instead of `repokernel@latest`.
- **`JIRA_ALLOW_PRIVATE_HOSTS=1` env opt-in** for self-hosted JIRA
  Server / Data Center on RFC1918 private networks. Loopback hosts
  (`127.0.0.1`, `localhost`, `::1`) stay blocked unconditionally to
  preserve SSRF defense.
- **`treat-runtime-as` Action input** (`failure` default, or
  `neutral`). Lets teams with flaky CI infra opt to convert
  `EXIT_RUNTIME` (`2`) into a neutral exit `0` so transient
  `repokernel` install hiccups or runtime crashes do not block
  unrelated PRs.
- **`CONFIG_INVALID` `RepoKernelErrorKind`** for render-time
  configuration errors (branch pattern violations, malformed tracker
  refs, reserved-token usage). Distinct from `CONFIG_FILE_UNREADABLE`
  / `CONFIG_FILE_NOT_FOUND` so error reporting can route correctly.
- **Skill bumped to 0.5.0.** `packages/cli/plugin/skills/repokernel/`
  and `packages/cli/plugin/commands/rk-plan.md` teach agents about
  the three quick wins. `examples/skills/repokernel-operator/` mirrors
  for in-repo browsing.
- **New docs:** [docs/usage/trackers.md](docs/usage/trackers.md) (full
  bridge contract, auth, failure semantics, security notes),
  [docs/usage/ci.md](docs/usage/ci.md) (action inputs, behavior
  matrix, pinning, fork instructions),
  [docs/recipes/tracker-driven-flow.md](docs/recipes/tracker-driven-flow.md)
  (end-to-end recipe wiring all three).

## [1.12.1] - 2026-04-30

### Documentation

- Updated the bundled operator skill metadata and changelog for the 1.12.0 hardening release.

## [1.12.0] - 2026-04-30

Closes the 17-finding master-blueprint hardening pass. Ten PRs landed
against `main` followed by a single consolidated commit applying the
blocker + high review fixes surfaced by parallel sonnet code reviews.

### Added

- **`rk recover --preview | --apply`** — audits operational state under `<git-common-dir>/repokernel/` for corruption (`worktrees.json` parse failures, `RUN-NNN.json` schema failures, stale lane claims with dead PIDs or terminal owner runs) and, on `--apply`, quarantines corrupt files as `<path>.corrupt.<isoUtc>.<rand>` before rebuilding `worktrees.json` from `git worktree list --porcelain`. Branch-shape regex anchored on `worktrees.branchPrefix` so foreign branches (`feature/E-001`, `topic/E-1/S-2`) are not adopted. Apply path runs under `withLockRetrying('recover', opRoot)` so concurrent invocations serialize. `rk doctor` surfaces operational corruption and points at this command.
- **`rk create sprint --enqueue`** — synthesizes the queue slot and sets `status: queued` in one step. Errors loudly when the lane has no queue file (pre-flight check before any disk mutation, no orphan state).
- **`--json` envelope on every `rk create <kind>`** — stable `{ kind, id, file, updated, next_actions }` shape so agents can chain without parsing prose.
- **`safeRepoPath(cwd, rel)` + `LaneNameSchema` + `escapeRegexLiteral`** exported from `@repokernel/core`. Lane names are now strict single-segment identifiers (rejects `.`, `..`, `.git`, `/`, `\`, NUL, Windows reserved device names) and apply across `LaneFrontmatterSchema`, `SprintFrontmatterSchema`, `QueueFrontmatterSchema`, `RunSchema`, and `policies.defaultLane`.
- **`atomicWriteText` + `atomicCreateText` + `StickyRedactor`** in `packages/cli/src/lifecycle/`. `atomicCreateText` falls back from `link()` to rename-with-precheck on `ENOTSUP`/`EPERM`/`EXDEV` for non-hardlink filesystems. The sticky redactor scrubs multi-line PEM-style private-key bodies end-to-end (per-log-file state in `runLogs.appendLog`).
- **`automation.checksTimeoutSeconds` (default 1800s)** with SIGTERM/SIGKILL escalation and process-group cleanup; `agents.<name>.envPassthrough` for explicit env opt-in. Default agent env allowlist now covers Windows essentials (USERPROFILE, APPDATA, LOCALAPPDATA, SYSTEMROOT, SYSTEMDRIVE, WINDIR, COMSPEC, PATHEXT, PROCESSOR_ARCHITECTURE/IDENTIFIER, NUMBER_OF_PROCESSORS) plus locale (LANG, LC_ALL, LC_CTYPE) and color env.
- **`effectiveReviewRequirement` + `effectiveReviewRequired`** helpers in `@repokernel/core/validator`. Returns a discriminated reason (`'project-opt-out' | 'sprint-flag' | 'threshold' | 'none'`) so `reviewIntegrityRule` can scope live emission to the threshold-bypass path only (legacy per-sprint-flag stays audit-only).
- **Architecture split: `registers/create.ts` + `registers/lifecycle.ts` + `util/program.ts`** — index.ts shed ~140 lines. Help-snapshot test pins the externally-observable command surface so future refactors can't silently change the verb table.

### Changed

- **`rk run --mode <value>` and `rk runs --status <value>`** validate against `RunModeSchema` / `RunStatusSchema`. Bad input exits `EXIT_USAGE` (64) instead of silently coercing to `assisted` / returning empty results.
- **`isWorktreeCheckout`** uses realpath-canonicalized paths for the comparison and short-circuits identical raw strings (preserves the `.git` literal guard).
- **`commonGitDir`** routes through `normalizeGitPath` so `operationalRoot` (and every state path built on it) compares canonical filesystems.
- **All RK state writes go through `atomicWriteText` / `atomicCreateText`**: `mutate.ts`, `registry.ts`, `runState.ts`, `laneState.ts`, `counters.ts`, `worktree.ts`, `fastpath/taskAlias.ts`, `fastpath/synthesize.ts`, `commands/queue.ts` (locked `appendSlotToQueue`), `commands/registry.ts`. Atomicity from temp+rename; durability across kernel-level crash is owned by `rk recover`.
- **Concurrency boundaries tightened**: `releaseLane` re-reads ownership inside `withLock(\`lane-${lane}\`)`; `appendSprintToEpic` runs under `withLockRetrying(\`epic-sprints-${epicId}\`)`; fastpath `synthesizeTaskState` wraps the entire id-allocation + write sequence in a single `fastpath-create` lock with bounded EEXIST retry loops (max 50 per artifact). Alias is published with fully-formed content (no placeholder leak on crash).
- **Exit-code table**: documented all six exit codes (0/1/2/3/4/64) with constant names in `docs/internals/cli-reference.md`. Doc-truth test pins it.
- **Operator skill verdict** corrected from `approved` → `accepted` to match the actual review-verdict enum.

### Fixed

- **Configured writes inside `.git`** — `paths.*` values containing `.git` segments are rejected at config load.
- **Lane traversal** — `--lane ../../x` rejected at CLI boundary AND at every schema consuming `lane`.
- **Regex injection at the CLI boundary** — `findEntityFile`, `deterministicReviewId`, `findReviewFile`, and the fastpath sprint-status regex all route ids through `escapeRegexLiteral`. CLI surfaces validate `--epic` (`EpicIdSchema`) and `--after` (`SprintIdSchema`) before the regex stage.
- **`rk validate` review-policy bypass** — the threshold path (`requireReviewForShippedFromSprintId`) is now caught at live scope; the legacy per-sprint-flag path stays audit-only so existing projects don't go noisy on upgrade.
- **`runConfiguredChecks` timeout never reached close paths** — `lifecycle.ts` (sprint close) and `epic.ts` (`epic close --run-checks`) now route through `runConfiguredChecksFromConfig` so `automation.checksTimeoutSeconds` actually applies.
- **External agent env leak** — custom agents (`agents.<name>` config blocks) no longer inherit the parent's `OPENAI_API_KEY`, AWS creds, etc. unless explicitly opted in.
- **Log secret leakage** — `appendAgentLog` / `appendLifecycleLog` route every line through `redactSecrets` + the sticky PEM redactor before writing.
- **Ollama symlink read/write** — context-gather skips tracked symlinks via `lstat`; the new `assertWriteSafe` helper realpath-resolves the closest existing ancestor and rejects writes through tracked-symlink-to-outside.
- **Quarantine timestamp collisions** — `rk recover --apply` quarantine names include 6 bytes of entropy.

### Internal

- Coverage gate enforced on the root `ci` script (`pnpm -r test:coverage` after tests). Thresholds: core 88/84/91/88, cli 60/75/80/60. The cli stmts/lines floor lifts past 80% once the deferred run.ts split lands.
- Test count: 327 core + 900 cli + 1 skipped pass (was 290 + 808 pre-blueprint).
- 17 of 17 blueprint findings closed. 30 of 30 sonnet code-review findings (8 blocker, 13 high, 9 nit) addressed in the consolidated follow-up commit.

## [1.11.0] - 2026-04-29

### Added

- **`rk fix --apply` mechanically resolves two new finding categories.** `SHIPPED_SPRINT_IN_QUEUE` and `CANCELLED_SPRINT_IN_QUEUE` now auto-route to a `remove-sprint-from-queue` safe-fix that drops the dead slot from the lane queue (the live close path already cleans the queue; this addresses pre-fix backlog and recovery scenarios). `SPRINT_WORKTREE_LEAKED` findings split by safety class: ghost records (path no longer on disk) become a `prune-leaked-worktree-record` safe-fix that scrubs the entry from `worktrees.json` under the existing lock; entries whose path still exists stay as a manual suggestion with the exact `git worktree remove "<path>"` command pre-populated, since `--force` removal is destructive.
- **`rk inspect <id> --json` gains a `derived` block (additive, schemaVersion=1).** Sprint inspect emits `derived.depends_on_resolved` (each dep's current status), `derived.review_resolved` (linked review's verdict, with a `verdict: 'missing'` sentinel when the file is gone), and `derived.epic_resolved`. Epic inspect emits `derived.sprints_progress` (`total` / `shipped` / `cancelled` / `in_flight` / `remaining_ids`). Review inspect emits `derived.sprint_resolved` (always present — `status: 'missing'` sentinel when the linked sprint is absent). All resolution uses the existing graph; no extra fs reads. Replaces multi-call jq patterns over `rk ls`.
- **`rk ls sprints --last N`.** Returns the N most recent sprints by activity timestamp (`closed_at ?? started_at` desc; tied timestamps tiebreak by id desc, deterministic). Combinable with the existing `--epic` / `--status` / `--lane` filters.
- **`rk next --json` enriched (additive).** Three new top-level fields — `active_epic_progress` (the lex-first `status: active` epic's progress, partitioned identically to `rk inspect`'s `sprints_progress`; `null` when no epic is active), `last_closed` (most recent `closed_at` across the project, any lane / epic), and `queue_depth` (`{ lane, slots, queued, active }` for the resolved lane). All three appear regardless of `result` so consumers don't branch on lifecycle state.

### Changed (additive — no schema break)

- **`rk ls epics --json` shape: dense `sprintCounts` plus `total`, `progressPercent`, `sprints`.** `sprintCounts` is now zero-filled across all 8 `SprintStatus` keys (planned, pending, queued, active, review, shipped, reopened, cancelled) — consumers no longer need `?? 0` guards. New top-level fields: `total`, `progressPercent` (round((shipped/total)*100)), and `sprints` (ordered id array). Terminal table view unchanged.
- **CLI `--last` guard hardened.** `rk ls sprints --last 0` and `--last -N` now produce a clear stderr message and exit 2 at the CLI layer (previously only the command layer rejected them, which made library callers see a different error path).

### Documentation

- **`repokernel-operator` SKILL.md hardens id-allocation + cwd rules.** §1 Authority adds two explicit bans: (a) never derive next ids by listing `.repokernel/plan/**` — `rk create <kind>` allocates under a lock; (b) confirm `rk status --json .configPath` matches user intent before any mutating call. §2 ban on `grep`/`ls` substitution extends to entity-id derivation. §3a (new) shows the canonical scaffolding flow with `--after S-PREV` for sequential chains. §9 anti-patterns adds the two new entries. §10a (new) documents machine-readable shapes for `rk inspect`, `rk ls`, and `rk next` — one source of truth instead of agents reverse-engineering rendered text. The bundled `/rk-plan` slash command body mirrors these rules; planning is where the id-derivation trap most often fires.

### Internal

- New CLI surface tests: `packages/cli/test/fix.test.ts` (queue + worktree safe-fixes), `packages/cli/test/inspect.test.ts` (derived block + missing sentinels). Existing `ls.test.ts` and `next.test.ts` extended for the new fields. Total: 794 → 808 tests.

## [1.10.1] - 2026-04-29

### Added

- **`rk review-aggregate --findings <json>` — third aggregation mode for finding-driven panels.** Accepts a `ReviewFinding[]` JSON array (the same schema written by `rk review-create` and panel agents), maps each finding's severity to a panel contribution (`CRITICAL`/`HIGH` → RED, `MEDIUM` → YELLOW, `LOW` → GREEN), and returns the RED-dominant aggregate. Mutually exclusive with `--verdicts` and positional sprint-id; exits `EXIT_USAGE` if combined. `--json` emits `{aggregate, source:'findings', findings_count}`. Intended for downstream pipelines (e.g. DomicileVault `review-sprint.md`) that write findings directly to `R-NNN.md` without going through a multi-reviewer panel: `rk review-aggregate --findings "$(jq -c '.findings' reviews/R-NNN.md)"`.
- **`rk review-create --sprint <id>` — hand-author a review stub with the full v2 scaffold.** Allocates a fresh `R-NNN` ID (or returns the existing pending stub — idempotent), then writes a richer body: YAML frontmatter with `id`, `sprint_id`, `verdict: pending`, `findings: []`, `created_at`, `changed_files`, `paths_checked`; and body sections `## Summary`, `## Findings`, `## Verdict` with authoring instructions. Intended for agents or humans that write findings inline rather than via a multi-reviewer panel. `--json` emits `{reviewId, sprintId, file, reused}`. Idempotency: a second call for the same sprint returns the existing stub with `reused: true` without overwriting the file.
- **`rk next --json` now includes per-slot `reason[]`.** Each entry in the `queue` array gains a `reason: string[]` field explaining why a sprint is not runnable (`[]` for runnable sprints). Agents previously had to infer the blocking cause from human-readable output; this surfaces the same logic as a machine-readable array to avoid wasted turns.

### Changed (BREAKING)

- **Validator rules now carry a `scope` tag — `live` (default) or `audit` (opt-in).** Long-lived projects accumulate "historical hygiene" findings on frozen shipped state — e.g. shipped sprints missing `base_sha` / `closed_at` / `end_sha` / accepted review because the close pipeline did not capture them at the time. These findings are not actionable post-ship (the data cannot be cheaply backfilled, the audit need rarely actualizes) and yet re-fired on every `rk validate` / `rk report` / `rk status` run, producing dozens or hundreds of noise lines per dogfooded project (115+ `SHIPPED_SPRINT_MISSING_BASE_SHA` in DomicileVault alone). The fix encodes the **frozen-state principle** as a first-class validator concept: rule registrations declare `scope: 'live' | 'audit'` and `runValidators({ ..., scope })` filters by scope (default `live`, pass `'all'` for both). The `shippedFieldsRule` (which emits all four `SHIPPED_SPRINT_MISSING_*` codes) is tagged `audit`; every other rule stays `live`. `rk validate` grows a new `--audit` flag to opt into the full surface; `rk report`, `rk status`, lifecycle gates (`rk run`, `rk start`, `rk close`, etc.) and registry generation all default to `live` and are now noise-free on historical data. `rk fix` always runs both scopes — its job is to repair fixable gaps regardless of whether they surface to validate by default. New core exports: `ValidatorScope` type, `ScopedRule` interface; `ValidationContext` and `ValidateProjectInput` both gain optional `scope` field. Migration: any CI relying on `rk validate` failing on `SHIPPED_SPRINT_MISSING_*` codes must now pass `--audit` (and ideally `--fail-on` explicitly); downstream code that imports the `rules` array from `@repokernel/core` must change `for (const rule of rules) rule(input)` to `for (const r of rules) r.run(input)` (and may filter on `r.scope`).
- **`rk report` is now a pure-console command with a lean default view.** It no longer writes a local HTML file or opens a browser; the report renders ANSI-colored text directly to stdout (respects `NO_COLOR`). The `--out <path>` flag is removed. The default view is signal-dense: a one-line headline (`<projectId> · N epic(s) · N sprint(s) · <health>`), an `EPICS` dashboard ranked by activity (active sprints listed under each epic; archived epics summarised as `+N archived (use --all)`), and a `NEXT` line that explains why no runnable sprint exists when blocked. Findings are aggregated by code (e.g. `SHIPPED_SPRINT_IN_QUEUE  ×2`) rather than dumped per-entity; `--all` expands the dashboard to every epic, every sprint per epic, and the per-entity findings list. `--json` now emits the **full** structured report (`project`, `generatedAt`, `counts`, `maxSeverity`, `next`, `epics[]`, `sprints[]`, `findings[]`) instead of `{ report: { path } }`. Migration: replace any `rk report --out X.html` automation with `rk report --json > X.json` (or just `rk report` for terminal viewing).

## [1.10.0] - 2026-04-29

### Added

- **`rk review-aggregate` — compute the panel verdict (GREEN/YELLOW/RED) outside `rk review-sprint`.** Wraps the existing `aggregateVerdict()` helper as a top-level CLI command so downstream protocol authors building their own multi-agent panels can ask RepoKernel for the canonical RED-dominant aggregate without re-implementing the rule. Two modes: `rk review-aggregate <SPRINT_ID>` reads the latest panel run from the sprint's review and returns its aggregate; `rk review-aggregate --verdicts GREEN,YELLOW,RED` aggregates an inline list with no project context required. Flags: `--json` emits a structured envelope (`aggregate`, `source`, `sprint_id`, `review_id`, `round`, `reviewers[]`); `--fail-on <GREEN|YELLOW|RED>` returns `EXIT_FINDINGS` when the aggregate is at least this severe, for shell-pipeline gating.
- **`rk brief` — render a markdown action-handoff brief from sprint or epic state.** Closes the pause-gate brief gap noted in downstream protocol audits. Sprint mode auto-detects the gate from current state — `review-fail` (verdict is `changes_requested` or `rejected`), `ready-to-close` (`accepted`), `pause` (`pending`), `blocked` (unshipped `depends_on`), or `status` (default) — and renders a templated markdown brief including the latest panel-run breakdown, findings, and a fenced "Suggested next action" with the exact `rk` command to unstick the gate. Epic mode renders the sprint table with per-row status, progress fraction, the next runnable sprint, and the suggested next action (`rk start`, `rk next`, or `rk epic close` depending on completion state). Flags: `--gate <type>` forces a specific template; `--json` emits a structured envelope including the markdown.
- **`rk scaffold command <name>` — generate the canonical `.claude/commands/<name>.md` + optional `.agents/protocol/<name>.md` skeleton pair.** Removes the boilerplate every downstream consumer otherwise writes by hand. Output is intentionally vendor-agnostic — the command file records the caller's abstract tier (e.g. `orchestrate`, `fast`, `synthesis`) as a comment, not a `model:` field; consumers add `model:` per their harness's tier-to-model mapping after scaffolding. The `vendorAgnostic` CI guard in `@repokernel/core` ensures no vendor model identifier (haiku/sonnet/opus/gpt-N/claude-N) leaks into the runtime source. Flags: `--description`, `--arg-hint`, `--tier`, `--with-protocol`, `--commands-dir`, `--protocol-dir`, `--force`, `--json`. Naming is enforced kebab-case for filesystem and slash-command-surface portability. Files refuse to overwrite by default; `--force` opts in.
- **`docs/recipes/protocol-layer.md` — cookbook for project-owned orchestration on top of `rk`.** Reference walkthrough for downstream consumers building their `.agents/protocol/*.md` + `.claude/commands/*.md` layer. Covers why `rk` intentionally does not ship project-specific orchestration (multi-agent panels, founder-action briefs, chained-epic loops), the two-layer commands+protocols pattern with the canonical 1-line command body, anatomy of both file types, worked examples using the new `rk review-aggregate` and `rk brief` helpers, the chained-epic sub-agent spawn pattern with halt conditions, anti-patterns, and how the recipe relates to the operator skill. Plus `docs/recipes/README.md` as the recipe index.

### Changed

- **Lifecycle verbs reordered (plan first) in README and the bundled plugin skill.** Both surfaces previously listed the six verbs in implementation order (`status, next, run, review, doctor, plan`), placing `plan` last despite being the first verb a new user should reach for. Reordered to lifecycle order — `plan` first (scope work before anything else), `doctor` last (diagnostic, not lifecycle): `plan → status → next → run → review → doctor`.

## [1.9.1] - 2026-04-29

### Added

- IDE adapter installs for Cursor, Windsurf, Copilot, Gemini CLI, and opencode through `rk install-skill`.
- `rk path-policy` and dynamic state-protection hook support for custom RepoKernel state directories.

### Changed

- Renamed `rk init --plan-dir` to `rk init --dir` and relocated generated state consistently under the configured base directory.
- Refreshed onboarding, reporting, README positioning, and browser-opening report UX.

## [1.9.0] - 2026-04-29

### Added

- Agent-operated plugin surface with `rk install-skill`, slash commands, hooks, and hardening for fresh-repo operation.

### Fixed

- Aligned plugin command contracts, slash names, and install behavior after the initial agent-operated workflow rollout.

## [1.8.2] - 2026-04-29

### Fixed

- Batch CLI hardening: flush-aware error pipeline, enum parsing, nested cwd discovery, mutation guards, `--unshipped`, and epic auto-close fixes.

## [1.8.1] - 2026-04-29

### Added

- End-to-end Claude Code and Codex walkthrough docs plus an asciinema fastpath demo asset.

### Fixed

- Resolved rk binary symlink detection before entrypoint checks.

## [1.8.0] - 2026-04-29

### Added

- **Cost-aware agent routing — `rk route` and `rk context --with-routing`.** RepoKernel now ships a deterministic recommender that picks an abstract agent tier (`light` / `standard` / `heavy` by default; consumer-overridable) for any sprint or epic from frontmatter + context state. RK is **agent- and vendor-agnostic by hard contract** — no model-vendor strings (`haiku`, `sonnet`, `opus`, `gpt-N`, `llama-N`, `claude-<id>`) appear in `packages/core` or `packages/cli`; the mapping from tier → concrete model ID lives in the consumer's skill or config. A CI grep guard (`packages/core/test/vendorAgnostic.test.ts`) keeps it that way.
- **New CLI surfaces.** `rk route <ID> [--profile <p>]` returns a JSON payload with `routing_hint` (tier, tier_set, reason, rule_id, fanout, signals, score). `rk context <ID> --with-routing` embeds the same hint in the full packet. Both call the same resolver — same answer, two surfaces. `rk route` is fast (<50ms) and skips the packet body for dispatcher use; `--with-routing` keeps the full packet for agents that need both at once.
- **Resolution order (first match wins).** (1) `extras.routing.pin_tier` — hard override; (2) `routing.rules` config policy — first match wins, AND across keys; (3) `extras.routing.prefer_tier` — soft hint; (4) `extras.routing.complexity` — `trivial|standard|deep` mapped ordinally into the configured tier list (vendor-agnostic); (5) score-based fallback over four signals: profile, estimated_tokens, allowed_paths_count, depends_on_count. The `score` integer plus full `tier_set` are exposed in every hint so threshold drift is auditable.
- **Project-level routing policy in `repokernel.config.yaml`.** Optional `routing.tiers` (length 2–8, unique, ordered cheap → expensive — defaults to `[light, standard, heavy]`) and `routing.rules` (max 16; flat `when` matcher, AND across keys, suffix operators `_lt|_lte|_gt|_gte`, bare key for equality). Closed `when` signal set: `profile`, `est_tokens`, `allowed_paths_count`, `depends_on_count`, `ac_count`, `review_required`, `gate`, `lane`, `extras_complexity`. Rules may declare `then.fanout` (max 8) for review-panel-style parallel dispatch. RK ships **zero baked-in rules**; the score fallback is the only built-in behavior.
- **Sprint/epic frontmatter `extras.routing` (opt-in).** Strict-validated namespaced jar: `complexity`, `prefer_tier`, `pin_tier`, `fanout`. `safeParse` + structured findings — typos surface as P2 routing findings rather than silently falling through to scoring. Invalid `pin_tier` against the configured `tier_set` becomes a P1 and falls back to scoring; the pin is never silently honored against an unknown tier name.
- **Two-tier and 4+-tier configs supported.** Length-aware tier indexing collapses or expands automatically; consumers configure `tiers: [a, b]` or `tiers: [t1, t2, t3, t4]` and the resolver and complexity hints adapt.
- **Markdown rendering of routing block.** `rk context <ID> --with-routing --format md` appends a fenced `## Routing` JSON block at the end of the packet so humans can read the hint when reviewing the packet by eye.
- **27 routing-resolver unit tests + 12 CLI integration tests + 14 config-validation negative-path tests + 2 vendor-agnosticism CI guards.**

### Public framing

RepoKernel can recommend a cheaper or stronger agent tier from deterministic sprint state. Cost-savings telemetry (audit log + savings calc) is intentionally deferred to a future release; the v1 surface is read-only by design.

## [1.7.1] - 2026-04-29

### Added

- `rk context` v1 deterministic context packet compiler and related worktree-head diff support.

### Fixed

- Hardened context overflow handling, path-label parsing, and budget-exceeded exit behavior.

## [1.7.0] - 2026-04-28

Reviewer-9 hardening epic: closes the four sharp public-contract gaps an independent reviewer flagged after 1.6.0 — custom-path close, NEXT.md parser blind spot, missing task surface, and tarball smoke that didn't exercise fastpath.

### Fixed

- **`rk close T-NNN` now honours custom config paths.** The pre-merge stage helper hardcoded `.repokernel` when restricting `git status --porcelain` and `git add` to RK-managed files, so configs that placed sprints/reviews/queues outside `.repokernel/` (e.g. `paths.sprints: docs/sprints`) silently dropped the worktree-side review-state mutation. The merge then carried stale state into main and the post-merge close guard tripped with `sprint S-001 is in queued after merge`. The stage set is now derived from a new `materialPaths(config)` helper in `@repokernel/core` that exposes the canonical RK-managed path set with `worktreeStaged` / `mainStaged` subsets.
- **`rk queue add` no longer prints a hardcoded registry path.** The "Updated:" line now uses `config.paths.registry` instead of literal `.repokernel/registry.json`, so custom registry locations are reflected truthfully.
- **`NEXT_MD_INVALID_ID` is now reachable for malformed slot bullets.** The parser regex pre-filtered to `S-\d+` so malformed entries (`- S-ABC`, `- s-001`, `- bogus`) were silently dropped and the documented P0 finding code never fired. The bullet capture is now permissive (`-\s+(\S+)`) and `SPRINT_ID_RE` does the validation, with `NEXT_MD_INVALID_ID` surfacing for each malformed bullet inside a `## Slot N` section. Prose bullets above the first slot still produce no false positives.
- **`rk close T-NNN` no longer prints a stale "git add … && git commit" hint.** The wrapper commits the close-side metadata itself and now passes `omitCommitHint: true` to the underlying close pipeline so the suggestion is suppressed.

### Added

- **`rk task list|status|inspect` for fastpath task aliases.** Read-only inspection commands over the existing `listTaskAliases()` / `readTaskAlias()` helpers. `list` supports `--status active|review|shipped|cancelled` plus `--json`. `status` shows id, sprint linkage, source, timestamps and (when present) the truncated `review_sha`. `inspect` adds resolved on-disk paths to the alias JSON, the synthesized sprint markdown and (when available) the review markdown, with `(not found)` placeholders when the project graph fails to load. The previously-stale `run \`rk task list\` to see available tasks` hint at the unknown-T-NNN error path now points to a real command.
- **Direct unit coverage for fastpath `closeTask`, `runTask`, `render`, `editor`, and `taskCommands`.** Coverage moves 54.91 % → 56.19 % statements and 36.82 % → 49.33 % on the fastpath module. Vitest thresholds raised 48 → 55 statements, 65 → 68 functions, 68 → 72 branches.
- **End-to-end fastpath round-trip in tarball smoke.** `scripts/smoke-fastpath.sh` drives `rk init` → `rk run -m "smoke fastpath" --agent fake` → `rk close T-001` against the published tarball and asserts the alias reaches `shipped` with a clean working tree. The publish workflow runs the script twice — once with the default `.repokernel/plan/*` layout and once with a `docs/`-rooted custom layout — replacing the previous `rk init` + `rk validate`-only smoke that could not have caught the custom-path close regression.

## [1.6.0] - 2026-04-28

Bundles three waves of fixes from an async-Nygaard-style review covering
lifecycle transactions, core dependency semantics, and CLI/release
contract.

### Fixed

- **Autonomous run loop no longer fails on its own metadata.** Between
  `runReviewCommand` and `runCloseCommand`, the loop now stages and commits
  the sprint→review flip, the review file, and the refreshed registry. After
  close it commits the close-side mutations (sprint→shipped, queue slot
  removal, review end_sha, registry). A single autonomous run leaves the
  repository fully recorded and clean.
- **Wave merge is transactional.** `mergeWaveBranches` captures the epic
  branch tip before the loop and, on conflict mid-wave, aborts the in-progress
  merge AND `git reset --hard`s back to the pre-wave tip. The returned
  `merged` list is empty on rollback, so callers see the wave as atomic. No
  more half-shipped state where some sprints landed in the epic branch and
  others left their lifecycle metadata stale.
- **`blocked_by` actually blocks.** Previously the validator checked
  `blocked_by` for missing references and cycles, but the resolver and wave
  builder ignored it at execution time — a sprint could declare itself
  blocked and still be selected to run. Now `blocked_by` is treated the same
  as `depends_on` in `nextRunnable`, `buildExecutionWaves`, and the parallel
  run loop's shipped-set.
- **`cancelled` upstream is now a soft block.** The parallel run loop used to
  treat `cancelled` upstream as satisfying a downstream `depends_on`, while
  the sequential resolver required `shipped`. The two paths now agree:
  `cancelled` upstream blocks downstream until a human re-targets or cancels
  it. Codified as the canonical rule in a new shared helper
  `isDependencyMet` (`core/graph/readiness.ts`).
- **Configured checks gate enforced before close.** `automation.checksCmd`
  was previously only invoked by `rk epic close --run-checks`. It now runs
  before every sprint close (sprint, fastpath, autonomous run loop). New
  `--skip-checks` opt-out for emergencies.
- **Autonomous multi-sprint review no longer halts on findings about other
  sprints.** `runReviewCommand` previously refused to proceed if a downstream
  queued sprint had an unshipped dependency — even when the dependency was
  the very sprint being reviewed. New `findingAppliesToSprint` filter scopes
  the blocking check to findings about the sprint, its review, its queue
  slot, or its epic.
- **Review panel policy snapshotted on the result.** The
  `reviewPanelConflictRule` validator no longer self-invalidates a YELLOW +
  `changes_requested` result produced under `yellow_blocks_close: true` if
  the policy is later flipped. Each panel run records its
  `panel_policy_snapshot`, and the validator reads the snapshot, not the
  live config.
- **Discard tells the truth about worktree release.** `rk task discard` now
  prints "released" only when the best-effort `git worktree remove` actually
  succeeded. On failure it prints "NOT released — clean up later with
  `rk lane release`" instead of misleading the user.
- **`worktrees.json` is crash-safe and race-safe.** All read-modify-writes
  go through a repo-level lock (`withLockRetrying`, 5s deadline) and use
  temp-file + rename for atomic writes. Concurrent rk processes can no
  longer clobber each other's records, and a crash mid-write leaves the old
  file intact.

### Added

- **`rk run T-NNN` resolves to the underlying epic and dispatches.** The
  retry path printed in error suggestions now actually runs. Errors clearly
  when the alias doesn't exist, is shipped, or was cancelled.
- **`rk run -m "..." --dry-run` actually previews.** Plumbs `dryRun` into
  the fastpath and prints a deterministic preview without writing files,
  committing, or invoking the agent.
- **`rk validate` surfaces leaked worktrees.** Both sprint-level
  (`findLeakedSprintWorktrees`, was unwired) and epic-level
  (`findLeakedEpicWorktrees`, new) leak validators run as part of every
  `rk validate`. Stale fastpath epic worktrees no longer accumulate
  invisibly.
- **`UNKNOWN_FRONTMATTER_FIELD` demoted to P3 advisory.** Unknown fields
  were always silently dropped at parse — the P1 severity was misleading.
  Now P3, matching the docs/UX in `explanations.ts`. Users wanting strict
  loading can lower their `severityFailThreshold`.

### Changed

- **`RegistrySprintSchema` v2 with previously-missing fields.** The registry
  was documented as the machine source of truth but omitted `blocked_by`,
  `allowed_paths`, `denied_paths`, `generated_paths`, and `review_required`
  — all of which gate runtime decisions. Schema bumped to v2; older registry
  files must be regenerated with `rk validate --write`.
- **`--lane` and `--limit` rejected on fastpath.** Both are epic-driven
  concepts; silently ignoring them on a single ad-hoc task was a
  trust-breaking CLI behavior. Now an explicit error before any mutation.
- **`scripts/release.sh` runs preflight before any version write.** A trap
  rolls bumped files back via `git checkout --` if any step between bump
  and commit fails, so an aborted release leaves the working tree clean.
- **`.github/workflows/publish.yml` smoke no longer swallows
  `rk validate` failures.** Dropped `|| true`. A broken `rk init` contract
  now blocks publish.

## [1.5.6] - 2026-04-28

### Fixed

- **`rk` works from any subdirectory of an initialized repo.** Every command
  now walks up from the caller's cwd to find `repokernel.config.yaml` before
  resolving plan paths, so `rk status`, `rk review`, `rk close`, etc. no
  longer ENOENT when invoked from `apps/web/` or another subdir. Implemented
  via a new sync helper `findProjectRootSync()` in `@repokernel/core` and a
  `resolveProjectCwd()` wrapper at the CLI entry layer. `rk init` is
  intentionally exempt — it must initialize at the caller's actual cwd.
- **`CONFIG_FILE_NOT_FOUND` error spells out the walk-up failure.** Replaces
  the old "config not found at <path>" with "repokernel.config.yaml not found
  in `<dir>` or any parent — run from a directory inside a
  repokernel-initialized repo, or run `rk init` here".
- **`allowed_paths`/`denied_paths` no longer flag rk-managed plan-state
  writes.** `rk start` and `rk close` mutate the sprint's own frontmatter
  file, the queue file, and `registry.json` as part of normal lifecycle —
  these are exempt from the path-policy check at review time. Sprints with
  `allowed_paths: ['src/**']` no longer need `.agents/plan/**` widening for
  `rk review` to proceed. Out-of-scope source changes are still caught.
  Exemption is config-driven from `paths.{sprints,reviews,queues,registry}`.

### Added

- **`rk close` surfaces newly-unblocked planned sprints.** When a close ships
  a sprint that completes another sprint's `depends_on` set, the close output
  now includes a `Newly unblocked:` section listing those sprints with their
  dep status, plus a copy-paste `rk queue add … && rk start …` next-step
  hint instead of the generic `rk next`. Backed by a new pure helper
  `findNewlyUnblockedSprints(graph, justClosedId)` exported from
  `@repokernel/core`.

### Changed

- **README rewrite for layered messaging.** H1 and 60-second fastpath
  unchanged. New `## For multi-task workflows` and `## Agent-operated by
  design` subsections introduce `rk next`, `rk epic status`, `allowed_paths`,
  and atomic review allocation as the level-2 pitch. `## Why` bullets
  refreshed and softened (no overpromising claims). Soft link to
  `docs/internals/parallel-waves.md` from both the new subsection and
  `## Advanced`.

## [1.5.5] - 2026-04-28

### Fixed

- **Fastpath: prose constraints are no longer dumped into `denied_paths`.**
  `rk run -m`/`rk run --stdin` synthesize a sprint from free-text input that may
  include human-readable constraints ("Do not add dependencies", "Keep
  implementation minimal"). v1.5.4 and earlier wrote those strings directly into
  `sprint.denied_paths`, where the path-policy validator interprets them as
  globs — a string like "Do not add dependencies" is meaningless as a glob and
  could even be a denial of an unintended path. Synthesized sprints now write
  `denied_paths: []`. The constraints remain visible in `extras.task_constraints`
  and in the rendered sprint body's "Constraints" section, so the audit trail is
  preserved.
- **Test flake: parallel fakeAgent teardown race against git pack files.**
  `removeRepo()` and the parallel-test `afterEach` now pass
  `{ maxRetries: 5, retryDelay: 100 }` to `fs.rm`, which is the documented
  remedy for the `ENOTEMPTY: directory not empty, rmdir '.git/objects/pack'`
  race on Linux (git gc subprocesses briefly hold pack files past test exit).
  Affected `test/fakeAgent/parallel.test.ts > pending_wave contains both sprint
  IDs`, intermittently failing the publish workflow; CI ran clean here is the
  publish loop.

### Changed

- **Package descriptions and keywords aligned with the v1.5.x positioning.**
  Root, CLI, and core `package.json` now describe the project as "Run AI coding
  tasks in isolated Git worktrees, with checks before merge." The CLI package
  keywords are reduced to `ai`, `agents`, `git`, `worktree`, `cli`,
  `developer-tools` — `orchestration`, `sprint`, and `workflow` are removed
  because they overpromise the higher-level epic/queue surface that is now
  intentionally secondary in the public README.



### Added

- **`rk cancel <id> [--reason <text>]` command.** Transitions any non-terminal
  sprint (`planned | pending | queued | active | review | reopened`) to
  `cancelled`, sets `closed_at`, records `cancel_reason`, and removes the sprint
  from its lane queue. No review pipeline is run — this is the rk-canonical path
  for abandoning stale-active sprints (e.g. one that was started but never
  produced any code) so the next queued sprint in the lane can start. The
  `LANE_ALREADY_ACTIVE` error from `rk start` now suggests `rk cancel <id>` as
  one of the remediation options. Adds optional `cancel_reason: string` to the
  Sprint frontmatter schema.
- **`REVIEW_INVALID_VERDICT` and `REVIEW_INVALID_FINDING_SHAPE` finding codes.**
  When a review file fails parse-time schema validation, `rk validate` now
  emits dedicated P0 findings instead of (or in addition to) the generic
  `PARSER_FAILURE`:
  - `REVIEW_INVALID_VERDICT` fires when `verdict` is outside the enum (e.g.
    `yellow`, `green`, `red`); the message quotes the offending value and the
    suggestion lists the valid set (`pending | accepted | changes_requested |
    rejected`).
  - `REVIEW_INVALID_FINDING_SHAPE` fires when any `findings[]` entry is malformed
    (e.g. legacy nested `{severity, category, data:{message}}`); the suggestion
    points to the flat `{severity, message}` shape required since v1.5.x.

  Both codes only apply to review entities; sprint, epic, queue, and lane parse
  failures continue to emit `PARSER_FAILURE` unchanged.

### Changed

- **`rk review-allocate` is now idempotent by `sprint_id`.** Before allocating
  a fresh review ID, the command scans the reviews directory under the existing
  `review-id` lock and reuses any review file that has matching `sprint_id` and
  `verdict: pending` — no counter advance, no file write, no orphan stubs from
  repeated probes. JSON output gains a per-row `reused: boolean` flag; non-JSON
  output marks reused rows with a trailing `(reused)`. Stubs that have already
  received a verdict (`accepted | rejected | changes_requested`) are NOT reused
  — calling allocate again for the same sprint produces a fresh ID, which is
  the correct behavior for re-reviews.

### Internal

- `allocateReviewIds()` now returns `Map<SprintId, { reviewId, reused }>`
  instead of `Map<SprintId, string>`. `rk run`, `rk review-reconcile`, and
  `rk review-allocate` callers updated.

## [1.5.4] - 2026-04-28

### Added

- `rk cancel`, idempotent review allocation, and specific review parse finding codes.

## [1.5.3] - 2026-04-28

### Removed

- **`rk migrate` command deleted.** The migration surface was premature infrastructure
  for a tool with a single consumer. Schema migration concerns are handled at parse time
  via the new `LEGACY_IGNORED_FIELDS` mechanism (see below); there is no command to
  run on upgrade.
- **`schema_version` field removed from all entity schemas.** Sprint, review, queue, and
  run frontmatter no longer declare or validate a `schema_version` integer. The field
  was noise with no meaningful enforcement. Existing files that still carry
  `schema_version: 1` (or `2`) are silently ignored at parse time — no
  `UNKNOWN_FRONTMATTER_FIELD` finding is emitted and no file edits are required.
- **Schema-version finding codes removed.** `REVIEW_SCHEMA_OUTDATED`,
  `REVIEW_SCHEMA_FUTURE`, `SPRINT_SCHEMA_FUTURE`, and `QUEUE_SCHEMA_FUTURE` are no
  longer emitted. Their explanation entries and `FindingCode` union members are removed
  from `@repokernel/core`.
- **`isV1Review` / `migrateReviewV1ToV2` removed from `@repokernel/core` public API.**
  The review-v1-to-v2 migration module is deleted entirely.

### Changed

- **`ParsedNextMd.schemaVersion` removed.** The `schemaVersion` field is no longer
  present on the object returned by `parseNextMd`. Consumers that read this field should
  drop the reference.

## [1.5.2] - 2026-04-28

### Added

- **`rk review-allocate` command.** Public CLI surface for the locked review-id
  allocator that `rk run` already used internally. Worktree agents that need a
  review ID outside the orchestrated wave path now have an rk-canonical entry
  point (`rk review-allocate --sprint S-NNN [--sprint S-MMM ...] [--json]`)
  instead of rolling their own scan-and-write logic.
- **`rk review-reconcile` command.** Detects sprints whose `review_id`
  references a missing review file, points at a review targeting another
  sprint, or shares an ID with another sprint. With `--apply`, allocates fresh
  review IDs through the locked allocator and rewrites the affected sprint
  frontmatter — a one-shot repair tool for projects that hit a parallel-write
  race in older versions.
- **`rk hotfix <description>` command.** Records an out-of-band fix as a
  fastpath task (T-NNN) without scaffolding a full sprint planning cycle.
  Reuses the existing fastpath synthesis path; the user references the T-NNN
  id in their commit message and runs `rk close T-NNN` later. Closes the ADR
  49 gap that left ad-hoc bug fixes with no rk-canonical home.
- **`rk epic close` pre-flight review-integrity gate.** Before mutating the
  epic frontmatter, close runs the `reviewIntegrityRule` for the epic's
  sprints and refuses to proceed when any P0/P1 finding is present (sprint
  references missing review, or review targets another sprint, or shipped
  sprint has no accepted review). `--force` bypasses, matching the existing
  incomplete-sprints behavior.
- **`rk create sprint` ergonomic flags.** `--after` is now repeatable and
  accepts comma-separated values for multi-edge fan-in (e.g.
  `--after S-185,S-182`). New flags `--allowed-path`, `--denied-path`, `--adr`,
  `--target-date`, and `--body-file` populate frontmatter at creation time so
  agents no longer need to edit the scaffolded file post-create. The
  next-step recommendation now prints `rk validate --fail-on P0,P1` to match
  the documented session protocol.
- **`reviewIntegrityRule` exported from `@repokernel/core`.** The rule was
  previously private to the validator engine; surfacing it lets `rk epic
  close` and other consumers call the integrity check directly without
  re-running the full validator suite.
- **`severityFailOnOrThrow` parser.** New CLI helper that accepts both
  single-value and comma-list forms for `--fail-on` (e.g.
  `rk validate --fail-on P0,P1`). The list collapses to the least-severe
  entry as the threshold; `--fail-on P0,P1` is equivalent to `--fail-on P1`,
  matching the threshold semantics already documented for the operator skill.

### Changed

- **ID counters moved to `<opRoot>/counters/<kind>s.json`.** Sprint, epic, and
  review IDs are now allocated from monotonic counter files at the operational
  root (`<git-common-dir>/repokernel/counters/`), not from a directory scan of
  the local working tree. The counter is shared across all worktrees of the
  same repository, so concurrent worktree agents get distinct IDs even when
  each is writing into its own working-tree copy. The counter is seeded from a
  one-time directory scan on first use to migrate existing projects
  transparently.
- **Lock acquisition gains a retry-with-backoff variant
  (`withLockRetrying`).** Used by the review-id allocator and the create-time
  ID counters so concurrent rk processes serialize cleanly through brief
  contention windows. The default `acquireLock`/`withLock` path is unchanged
  (immediate failure on contention) to preserve existing wave-lock semantics.
- **`rk registry --write` surfaces actual findings on config-invalid.** The
  prior `'config invalid; see validate output'` stub is replaced with the
  formatted findings table (or `--json` with the findings array), so users no
  longer need a second `rk validate` round-trip to learn what is wrong.
- **`operationalRootBestEffort` helper.** A non-throwing variant of
  `operationalRoot` that falls back to a project-local `.repokernel/_op`
  directory when no git repository is detected. Used by `rk create *`
  commands so they can scaffold entities before `git init` (e.g. fresh
  templates, test fixtures).

### Fixed

- **Parallel review-id collisions across worktrees.** Reproduces the
  DomicileVault E-025/E-029/E-030 failure: three worktree agents each running
  their own review pipeline assigned overlapping `R-NNN` values from
  worktree-local directory scans. The new counter-file allocator at the
  shared operational root, plus retry-aware locking, eliminates the race.
- **`rk create sprint --after` was single-edge only.** Multi-edge fan-in
  (e.g. `S-186 → [S-185, S-182]`) required manual frontmatter edits that
  contradicted the rk-canonical contract. Now repeatable + comma-aware.

## [1.5.1] - 2026-04-28

### Added

- **Process output limits.** External agent processes are killed after emitting more than 10 MB of combined stdout+stderr; reviewer processes are killed after 5 MB combined stdout+stderr. Both use a two-stage kill (SIGTERM → 5 s grace → SIGKILL) and the run/review resolves with the configured `failure_verdict` rather than hanging.
- **Owner-side SIGTERM/SIGINT handler.** When `rk run abort` signals the owner process, the handler synchronously kills every tracked agent process group and escalates to SIGKILL after a 5 s grace, preventing orphaned grandchildren that would otherwise keep writing to the worktree after the owner exited.
- **Run abort flag (`abort_requested`).** Setting this flag on a run signals the owner process to stop at the next checkpoint without waiting for the current sprint to finish. The abort subcommand now persists both `abort_requested: true` and `status: aborted` atomically, and the lane is released even if the state write fails.
- **`rk close` drift guard.** Each task alias records the worktree-branch HEAD captured the moment checks last passed (`review_sha`). `rk close` refuses to merge if the branch has advanced since, so manual commits made between `rk run` and `rk close` cannot bypass the check pipeline.
- **Duplicate entity detection.** `loadProject` now reports `DUPLICATE_SPRINT_ID`, `DUPLICATE_EPIC_ID`, and `DUPLICATE_REVIEW_ID` findings at P1 severity before graph construction, preventing silent ID collisions. Non-blocking parse findings are surfaced alongside duplicate failures so users see the full diagnostic set in one pass.
- **`RepoRelativeGlob` and `RepoRelativePath` path schemas.** New Zod schemas exported from `@repokernel/core` that reject absolute paths, `..` traversal, `.git` segments, and NUL bytes. The glob variant is used for `allowed_paths`, `denied_paths`, `generated_paths`, and quality-rule patterns; the path variant is used for `changed_files` and refuses `*` to keep literal-path semantics.

### Changed

- **Secret scanner scoped to staged paths.** `stagePathsAndCommit` now scans only the staged content for the paths it is committing, so an unrelated `scratch/.env.local` or other untracked file in the working tree no longer blocks RK metadata commits. The full-tree scanner is preserved as a separate exported helper for explicit use.
- **`UNKNOWN_FRONTMATTER_FIELD` severity raised from P3 → P1.** Files with unrecognised frontmatter keys now block project loading at the default threshold. Remove stray keys or update to a supported schema version.
- **Schema versions are now strict literals.** Sprint, queue, review, and run `schema_version` fields now accept only the exact supported version integer. Files written by a newer version of `rk` will emit a P0 `*_SCHEMA_FUTURE` finding rather than silently parsing.
- **Release script validates before tagging.** `pnpm release` now requires a clean working tree, runs `pnpm check`, `pnpm typecheck`, `pnpm -r build`, `pnpm -r test`, and a dry-run `pnpm pack` before writing the version commit and tag. Duplicate tags are rejected.
- **Publish workflow installs the packed tarball before publishing.** `pnpm pack` is now followed by an `npm install -g <tarball>` smoke step that runs `rk --version` and `rk init` in a fresh tmp repo, so a regression in CLI bundling cannot reach npm.
- Node.js `>=20` is now declared in `engines` for both packages.

### Breaking Changes

- **`allowed_paths` / `denied_paths` / `generated_paths` in sprint YAML**, and **`globs` in quality rules**, now reject absolute paths and paths containing `..` or `.git` segments. Update any project files that use absolute globs.
- **`changed_files` in review YAML and review packet** is now validated as a literal repo-relative path (`RepoRelativePathSchema`); values containing `*` are rejected. Move any glob patterns to one of the dedicated glob fields.
- **Any YAML file with an unrecognised frontmatter field** will now fail validation at the default P1 threshold instead of emitting a low-severity hint. Remove unknown fields before upgrading.

## [1.5.0] — 2026-04-27

### Added

- **Built-in `ollama` agent for local model execution.** Talks to a local [Ollama](https://ollama.ai) HTTP endpoint (default `http://localhost:11434`), reads the sprint packet plus up to 20 tracked files from the worktree, asks the model for a JSON response (`{ summary, files: [{path, content}] }`), writes the returned files, and commits. Configure via env: `OLLAMA_MODEL` (default `llama3.1`), `OLLAMA_HOST`, `OLLAMA_TIMEOUT_MS`. Whole-file replacement only — small local models cannot reliably emit diffs; richer multi-turn agents are still better served by the custom-adapter pattern (e.g. aider against an Ollama backend).

## [1.4.2] — 2026-04-27

### Fixed

- Review panel reviewer execution no longer crashes the test runner with an unhandled `EPIPE` when a reviewer process exits before the parent finishes writing its JSON input (e.g. timeout-driven `SIGTERM`, fast bail). `child.stdin` now has an `error` listener that swallows writer-side pipe errors; the failure path is already handled by the existing `child.on('error')` and the close handler's non-zero-exit branch. Surfaced as a CI failure on the v1.4.0 build.

## [1.4.1] — 2026-04-27

### Changed

- README quickstart now uses `--agent fake` so the three-command flow runs without API credentials. A follow-up note explains how to swap in `--agent claude` or `--agent codex`.
- Slimmer README subtitle: "Each task gets its own branch, audit trail, and review gate." replaces "RepoKernel keeps agent work isolated, reviewable, and tied to Git."
- "Auditable" bullet rewritten to be precise about what is committed and what is not: synthesis, agent commits, the auto-accepted review, and the merge each land as separate commits.
- "Vendor-neutral" bullet now lists the built-in adapters explicitly (Claude Code, Codex, `fake`, `manual`, plus any shell command).
- "Configuring checks" section makes the edit step explicit ("Edit it and add the commands…") instead of leaving the YAML as a floating example.
- "Advanced" section reframed as a question ("Need more than one task?") instead of "wraps a deeper machinery".
- Removed a placeholder TODO comment about the asciinema demo from the README; the demo embed will be added when the recording is published.

## [1.4.0] — 2026-04-27

### Added

- **Fastpath: `rk run` accepts a single task instead of an epic id.** New invocation modes: `rk run` (opens `$EDITOR` with a structured template), `rk run -m "<task>"` (inline), `rk run task.md` (file), `echo ... | rk run --stdin`. Existing `rk run E-NNN` flow is unchanged.
- `rk close T-NNN` and `rk discard T-NNN`. Close merges the worktree branch into the current branch, auto-accepts the review, marks the sprint shipped, and releases the worktree — atomically. Discard cancels the sprint and epic and releases the worktree without merging. Both refuse to operate on tasks in the wrong state.
- `.repokernel/tasks/T-NNN.json` alias files. Map the user-visible `T-NNN` to the underlying synthesized epic and sprint ids; auto-allocated by scanning the directory (no counter in `registry.json`). The synthesized epic and sprint conform to the existing schemas — no schema migration.
- `examples/fastpath/` — runnable minimal demo project.
- `docs/fastpath.md` — user-facing guide explaining the three-command flow and the audit trail it produces.
- `scripts/record-fastpath-demo.sh` — reproducible script for `asciinema rec` and similar tooling.

### Changed

- README rewritten around the fastpath as the entry point. Detailed feature surface preserved verbatim at `docs/internals/README-detailed.md`.
- `docs/` reorganized: deep references moved under `docs/internals/`. User-facing entry points (`docs/fastpath.md`) live at the top of `docs/`.
- `rk run` first positional argument renamed from `<epic-id>` to `<target>` to reflect the broader accepted forms (epic id, file path, or omitted for editor mode).
- `rk close` now accepts an optional id (`[id]` instead of `<id>`) and dispatches to the fastpath when given a `T-NNN` argument or no argument at all.

## [1.3.0] — 2026-04-27

### Added

- `rk epic close --run-checks` flag. Runs a configurable shell command (`automation.checksCmd` in config, or `--checks-cmd <cmd>` CLI override) before writing `status: done`. Non-zero exit blocks the close with a `CHECKS_FAILED` error. `--dry-run` skips execution. Enforces the build gate at the CLI layer rather than relying on protocol alone.
- `automation.checksCmd` config field. Shell command invoked by `rk epic close --run-checks`. Example: `"pnpm lint && pnpm type-check && pnpm test && pnpm build"`.
- `rk chain preview --epic <id>` now surfaces `planned` and `pending` sprints belonging to the epic as a "Planned (not yet queued)" section (text output) and `planned_for_epic` array (JSON output). Allows agents to pre-flight the full epic sprint chain before any sprint is queued.
- `rk chain preview` documented in `docs/cli-reference.md`.

### Fixed

- `rk close E-NNN`, `rk start E-NNN`, `rk review E-NNN`, `rk reopen E-NNN` now detect that the ID is an epic and return a targeted error message (e.g. "E-NNN is an epic; use `rk epic close E-NNN`") instead of the misleading "sprint E-NNN not found".

## [1.2.0] — 2026-04-27

### Added

- `rk epic close <EPIC_ID>` command. Transitions an epic to `done`, records `closed_at`. Requires all sprints to be `shipped` or `cancelled`; `--force` bypasses the guard with a warning. `--dry-run` previews the mutation without writing files. Closes the previous gap where agents had to edit epic frontmatter directly to mark an epic done.
- `closed_at` field on `EpicFrontmatterSchema`. Optional nullable ISO 8601 datetime, matching the pattern on `SprintFrontmatterSchema`.
- `mutateEpicFrontmatter` utility in `packages/cli/src/lifecycle/mutate.ts`.

### Changed

- `repokernel-operator` skill (§2 Pre-work checks) now uses a three-tier cost model. Tier 1 (`rk epic status`, `rk ls epics`, `rk next`) is the default session-start query. Tier 2 (`rk validate --fail-on P0,P1`) runs before touching code. Tier 3 (bare `rk validate`, `rk status`) is explicit-only. Prevents the 100+ P2 `SHIPPED_SPRINT_MISSING_BASE_SHA` flood from burning context budget at session start on mature repos.
- `repokernel-operator` skill §4 now shows `rk epic close` as a required step after all sprints ship.
- `docs/concepts.md` updated: epics now have a lifecycle command (`rk epic close`); `on_hold` and `cancelled` remain frontmatter-only transitions.
- `docs/cli-reference.md` and `docs/resume-recovery.md` updated for `rk epic close`.

## [1.1.0] — 2026-04-27

### Added

- `extras: {}` opaque pass-through field on `ReviewFrontmatter` (matching the existing field on `EpicFrontmatter` / `SprintFrontmatter`). Consumer-defined sidecar fields (e.g. `reviewers_run`, `cost_usd`, `iterations`) pass through without `UNKNOWN_FRONTMATTER_FIELD` warnings.
- `requires:` semver gate in `repokernel.config.yaml`. Projects can pin a minimum `rk` version; mismatched versions surface as `CONFIG_REQUIRES_NOT_MET` with a finding explanation.
- `repokernel-operator` agent skill at `examples/skills/repokernel-operator/SKILL.md`. Teaches AI coding agents to drive RepoKernel through `rk` commands rather than inferring lifecycle from prose.

### Changed

- `generatedBy` field on the registry now derives from the live `rk` version (no more drift between `package.json` and a hardcoded constant). Core's `generateRegistry` accepts an optional `generatedBy` input; CLI passes its own version automatically.
- Documentation rewritten for first-time visitors. README restructured around a hero, "why it exists", "what it is not", quickstart, and core concepts before reference material.

### Fixed

- `exactOptionalPropertyTypes` typecheck failure in `validate` command.

## [1.0.0] — 2026-04-27

### Added

- Epic membership now derived from `sprint.epic_id` (canonical source); `epic.sprints[]` becomes a curated ordering hint, not the membership source. Sprints with a back-pointer are always in the registry list; unlisted back-pointer sprints append at end. Eliminates bidirectional maintenance across all epics.
- New P2 finding codes: `EPIC_SPRINT_BACK_POINTER_CONFLICT` (ordering hint lists sprint whose `epic_id` points elsewhere) and `EPIC_SPRINT_NOT_IN_ORDERING` (sprint has back-pointer but is absent from ordering hint).
- `extras: {}` opaque pass-through field on `EpicFrontmatter` and `SprintFrontmatter`. RK validates known fields; `extras` content passes through unchanged. Unknown top-level fields still fail via `.strict()`. Eliminates the need for project-level sidecar YAML files.
- `rk registry --out <path>` for one-off registry generation to an override path. `--check` always uses the canonical config path.
- `rk doctor --fix` auto-creates missing `paths.generated` directory and parent dirs for `generated.files` entries. Non-generated paths remain user-managed.
- `rk --version` / `rk -v` — standard semver output from `package.json`.
- JSON output envelope table documented in `docs/cli-reference.md` with per-command `jq` accessors.

### Changed

- `paths.registry` now defaults to `.repokernel/registry.json`; no longer required in `repokernel.config.yaml`.
- `REGISTRY_GENERATED_BY` updated to reflect current version.

## [1.0.0-rc.3] — 2026-04-27

### Added

- `rk start --enqueue` flag for one-shot `planned → queued → active` transition without silent state-machine relaxation (F9).
- `rk reopen` now accepts `active` sprints; clears `started_at` on transition (F10).
- `rk chain preview --epic <id>` filters chain to a single epic (F11).
- `rk next --epic <id>` scopes the resolver to one epic and warns on unspawned sprints referenced by `epic.sprints[]` (F12). No heuristic context inference.
- `rk validate --since <sha>` triage-only filter that hides findings whose file did not change since `<sha>`. Display-only — does NOT propagate to ship/close/run paths (F14).
- `rk lane acquire --allow-dirty` escape hatch; default behavior now refuses acquiring a worktree from a dirty main tree with `WORKTREE_ACQUIRE_DIRTY_TREE` (F3).
- `rk fix --apply` wired with real regeneration for the four existing safe fixes (mkdir, registry regeneration via `generateRegistry()`, default-queue scaffolding, deprecated-field stripping). Added `--apply --yes` for CI; `--base-sha <sha> --sprint <id>` for operator-asserted base_sha repair (F7a/b/c/d).
- `rk migrate` now also walks `<paths.reviews>` and applies the v1→v2 review schema transform (collapses `category|description|fix_hint` into `message`). Idempotent (F5).
- `findProjectRoot()` exported from `@repokernel/core`; `loadConfig` walks parent directories git-style (F13).
- New finding codes: `DEPRECATED_FIELD` (P3), `UNKNOWN_LANE` (P2), `SHIPPED_SPRINT_MISSING_BASE_SHA` (P2), `REVIEW_SCHEMA_OUTDATED` (P2), `REVIEW_SCHEMA_FUTURE` (P0).
- `KNOWN_DEPRECATED_FIELDS` map in config schema; recursive walk strips known-deprecated keys before Zod parse and emits P3 warnings (F1).
- `unknownLaneRule` validator (F4) — authoritative lanes are lane files + queue lanes only; sprint frontmatter declaring a lane never makes that lane authoritative.
- `REVIEW_SCHEMA_VERSION = 2`; review schema gains `schema_version` field.

### Changed

- `rk start` on a `planned` sprint now returns an actionable error pointing at `rk queue add` or `--enqueue`, instead of the previous generic "requires status queued or reopened" message (F9).
- `rk close` resolves the working-tree clean check via the worktrees registry → control cwd, never via lane derivation (F2). Now honors `config.git.requireCleanWorkingTreeForClose`.
- `rk review` generates deterministic `R-NNN` review IDs from sprint IDs (S-007 → R-007) instead of relying on the central `nextId()` counter; falls back on collision (F6).
- `LoadConfigResult` and `LoadProjectResult` carry a `warnings` channel; `validateProject()` merges config warnings into the sorted findings array.
- `rk fix --apply` regenerates registries from the live project graph rather than writing empty stubs.

### Fixed

- Root config discovery now works from any subdirectory of the project (F13).
- `rk run --lane <X>` rejects unknown lanes with an authoritative-lane suggestion list (F4).
- Review parser auto-migrates v1 frontmatter in-memory so legacy review files load with a P2 hint instead of failing the whole project parse (F5).
- `duplicateIdsRule` already covered reviews — no duplicate validator rule was added (F6); F7c safe fix renumbers the duplicate via `nextId()` and updates the linked sprint's back-reference.

### Security

- `rk fix --apply` never guesses a `base_sha`. Only fills from `run.completed_sprints[].start_sha`, the linked review's `base_sha`, or operator-asserted `--base-sha`. Otherwise the finding stays in manual-required (F8).

## [1.0.0-rc.2] — 2026-04-27

### Fixed

- Tightened RC1 edges around agent defaults, cwd hints, targeted staging, SHA capture, and stable publish gating.

## [1.0.0-rc.1] — 2026-04-27

### Added

- RC1 readiness pass for sprint metadata hardening, vendor-agnostic agent runners, NEXT.md slot system, and review-panel foundations.

## [1.0.0-beta.1] — 2026-04-26

### Fixed

- `rk run --resume` on terminal runs now returns a clear, actionable error instead of
  "not yet implemented". Affected halt_reason values: `epic_completed`, `no_runnable_sprint`,
  `config_error`, `epic_not_found`, `path_conflict`, `user_abort`.
- `rk review-verdict <id> rejected` now surfaces a warning to stderr and provides manual
  resolution instructions when the auto-revert encounters a merge conflict. Previously the
  conflict was silently swallowed, leaving the working tree dirty and sprint status unchanged.
  On conflict, `git revert --abort` is called automatically so the working tree is left clean.

### Added

- Coverage reporting via `vitest --coverage` (`test:coverage` script in both packages).
- `@vitest/coverage-v8` devDependency; produces `text` + `lcov` reports under `coverage/`.
- npm publish workflow (`.github/workflows/publish.yml`) triggered on `v*` tags.

### Chores

- Version bumped from `0.1.0-alpha.1` to `1.0.0-beta.1`.

## [0.1.0-alpha.1] — 2026-04-25

Initial alpha release.
