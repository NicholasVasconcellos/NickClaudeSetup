# Agent Notes

Non-obvious rationale and gotchas that don't belong inline. Keep terse. Add
entries under the file they're about. Delete entries when the rationale is
no longer load-bearing.

## packages/orchestrator/src/claude.ts

**`RunTaskOptions.resumeSessionId`** — when set, CLI spawns with
`--resume <id>`. The `prompt` arrives as a new user turn in the existing
session, so callers should send a short continuation (not the full original
prompt — that re-inflates tokens and fights the cached context).

**`killedByUs` / `timedOut` flags** — `exitCode: -1` is our own convention
for "we sent SIGTERM." `timedOut` disambiguates the `setTimeout` case from
external-signal aborts so callers can surface `plan_parse_timeout`.

## packages/orchestrator/src/project.ts

**`agentParsePlan` prompt branches** — fresh runs inline the full
`get-tasks` skill body; resume runs send a short nudge only. The skill +
plan are already in the session's cached context after the first run.

**`parseSessionIdFromLine`** — `session_id` is emitted in the very first
`{type:"system", subtype:"init"}` stream-json event. Captured and persisted
in `parse-plan-meta.json.sessionId` for the "Resume parse" UI button.

**`writeMeta` is best-effort** — disk failures are swallowed; live stream
and DB state are still valid. We never fail a parse on meta-write errors.

**CLI `load-tasks` writes a synthetic meta** — `model: "manual-load"`,
zeroed usage, `errorKind: null`, so the dashboard's `parseStatus` badge
shows "Ready" after CLI ingestion. `sessionId: null` since no agent ran.

## packages/orchestrator/src/runner.ts

**Phase commits happen runner-side, not agent-side** — `runPhase` calls
`git.commitPhase` after each successful agent run (stage + commit in the
task's worktree). Skills don't instruct agents to commit and agents can't
be trusted to do it on their own, so without this the task/N branch would
stay at main's tip and `git merge --no-ff task/N` would silently no-op,
exit 0, and mark the task "merged" while losing all work. Empty diffs
skip silently. Commit failure is non-fatal and logged.

**Merge no-op is its own failure path** — `_doMerge` branches three ways
on `git.mergeTask` result: `success`, `!success && conflicts.length === 0`
(HEAD didn't move — fail the task loud, don't run conflict agent), and
`!success && conflicts.length > 0` (run conflict agent). `git.mergeTask`
captures HEAD pre/post and throws if unchanged so post-merge exit-0
no-ops surface as failures instead of silent success.

**Project-switch handlers (`project:create`, `project:load_tasks`,
`project:resume_parse`, `project:open`)** all repoint the runner at the
target project: set `this.config.projectDir` then call `swapDatabase()`.
`swapDatabase()` also pushes the new dir into `EventBus.setProjectDir()`
so `files:tree` queries reflect the active project. Don't run any of these
mid-execution — there's no guard against in-flight task work, only against
concurrent project-create operations.

**Single-flight guard `this.creatingProject`** — reused for create / load /
resume / open so the user can't fire a second project-switch while one is
in flight.

**`project:open`** — the "activate an existing scaffolded project that
already has tasks in DB" path. Distinct from `project:load_tasks` (which
seeds the DB from `tasks.json` and refuses if tasks already exist). Open
just swaps DB + replays `task:init` for each existing task so the dashboard
graph rebuilds.

**`prompt:submit` (Planning Chat / InlinePrompt)** — single-shot
`ClaudeRunner.runTask` against `this.config.projectDir` using the
`models.planning` model. v1 ignores `threadMode` (no session resume —
`extractAssistantText` reads only the terminal `result` envelope from
stream-json stdout). For per-task chat, all prompts run against projectDir
not the task's worktree (worktree isolation isn't needed for read-only
chat).

## packages/orchestrator/src/state-machine.ts

**`blocked` state — transitions** — `blocked` is a universal terminal-ish
state that can be entered from any active state and exited via
`unblock()` → `pending` (preserving phase so resume picks up the same
session). Paired with WS event `task:blocked` + dashboard
NotificationsPanel (no WhatsApp yet; in-UI only).

## packages/dashboard/src/components/PhaseTokenDonut.tsx

**Sources data from `task.contextHistory`** — one `PhaseContextInfo`
entry per `task:agent_finished` event. Rendered inside task detail
(page.tsx). Percentage = fresh ctx %. Cost rollup on the right comes
from the task-level `cost`/`tokensIn+tokensOut` accumulators.

**Main vs subagent split** — the donut's `tokensUsed` /
`contextPercentage` reflect **main-agent only** usage. Stream-json
messages with `parent_tool_use_id` set come from Task subagents, which
have their own independent 200K windows and must not inflate the main
agent's peak (previously caused 300–800K phantom readings). Subagent
aggregate is surfaced on hover (count + sum of per-subagent peak
in+out). Split happens in `orchestrator/src/claude.ts :
parseCostFromOutput` and `orchestrator/src/project.ts :
parseUsageFromLine`.

## packages/dashboard/src/app/page.tsx

**Detail/Logs vertical split** — the bottom Panel (inside the main
vertical split) is itself a nested PanelGroup so the LogViewer gets its
own resize handle instead of a fixed 250 px cap. LogViewer is passed
`maxHeight` undefined → it expands with flex to fill its panel.

## packages/dashboard/src/components/ProjectSetup.tsx

**"Resume parse" vs "Retry parse" buttons** — both can render at once.
Resume is preferred (cheaper, preserves context) but retry is the safe
fallback when `sessionId` is null (pre-fix runs) or the resumed session
was purged by claude CLI history limits.

**"Load tasks from tasks.json" button** — only visible when the project
has 0 DB tasks AND `tasks/tasks.json` exists. Used to recover projects
whose parse agent wrote the file but never reached the DB-insert step
(e.g. killed mid-parse, DB corruption).
