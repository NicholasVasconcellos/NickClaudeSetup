# Issues

Things observed during oversight of pkmn-t6 that aren't in the silent-merge fix scope. Triage/followups.

## pkmn-t6 phantom merges (data rollback)

Tasks 1, 2, 3, 8, 9 have `state='merged'` in pkmn-t6 DB but their code was never persisted to main. Pre-fix silent no-op swallowed them.

Recovery options:
- `UPDATE tasks SET state='pending', phase=NULL WHERE id IN (1,2,3,8,9)` and re-run. Dependents (4/6/16/64 et al) should then have correct base state for their execute phases.
- Accept the loss: mark upstream skipped, patch dependents' contextFiles manually.

Not touched by the merge-fix commit since it's data, not code.

## Context donut reads 100% on busy phases

Noted in d130d51 body. Per-phase context % = SUM of all internal subagent tokensIn over a phase vs a single-call 200K limit. Real context window never inflated — it's a display bug. 3e9611b split main-agent vs subagent peaks, which fixes the total-tokens inflation but not the single-call vs sum-over-phase mismatch. Donut color thresholds fire prematurely.

## execute / review phases occasionally SIGTERM (exit -1)

Observed during the 2026-04-23 run: task 6 execute, task 64 review both died with `exit -1` (the runner's SIGTERM convention, set in claude.ts). Auto-retry kicked in, so not blocking, but cause unknown — could be claude CLI internal timeout, `runTask` timeout, overall-timeout tripping, or abort controller firing spuriously. State machine handles it but we're burning tokens on retries.

Followup: log which signal path fired (`timedOut`, `killedByUs`, or external) in the agent_runs row so post-mortem is possible.

## merge_events table lacks HEAD sha columns

The silent-merge-fix commit adds a runtime assertion that HEAD moved post-merge, but `merge_events` still only records `status` (success|conflict). No `head_before`/`head_after` columns for forensics. Low priority — runtime fail-loud covers the main concern — but would make future diagnostics trivial.

## Spec skill silently no-ops on non-test-frameworks

Spec agent produced 0 file changes on pkmn-t6 (Godot project, no JS/TS test runner). `commitPhase` correctly skipped the empty tree. Agent didn't log a clear "no test framework; skipping spec" line — just silently finished. Makes token spend look unexplained. Skill should require an explicit "no-op because X" output so the log is self-documenting.
