# Software Architecture Claude Plugin

> Adaptive and evolutionary software architecture practice for the full
> SDLC. Grounded in Neal Ford's *Fundamentals of Software Architecture*
> and *Software Architecture: The Hard Parts*.

This plugin embeds architecture in the development process rather than
running parallel to it. Skills, commands, agents, and hooks all converge
on a single goal: **when a developer is about to make an architectural
decision, the right context shows up.**

## What's in the plugin

### 11 Skills

| Skill | Origin | Coverage |
|---|---|---|
| `architecture-decision-records` | extracted | ADR practice, routing across repos |
| `architectural-fitness-functions` | extracted | Fitness as code, drift prevention |
| `technology-radar` | extracted | Adopt/Trial/Assess/Caution |
| `bdd-for-architecture` | extracted wrapper | BDD as architectural verification |
| `event-storming-for-architecture` | extracted wrapper | Domain → boundaries → services |
| `architectural-characteristics` | new | Eliciting & prioritizing -ilities |
| `architectural-trade-offs` | new | Hard Parts decision archetypes |
| `evolutionary-architecture` | new | Continuous architectural verification |
| `architecture-governance-levels` | new | 5-level governance + C4 model |
| `tdd-as-architectural-discipline` | thin pointer | Inner-loop framing |
| `conceptual-integrity` | new | Placement fit check for new capabilities |

### 10 Commands

All commands use the `/software-architecture:` prefix.

- `/software-architecture:decide` — guided ADR creation
- `/software-architecture:trade-off` — Hard Parts trade-off analysis (no ADR)
- `/software-architecture:fitness` — author or run fitness functions
- `/software-architecture:radar` — propose a radar ring change
- `/software-architecture:review` — architectural review of current diff
- `/software-architecture:characterize` — workshop architectural characteristics
- `/software-architecture:context` — multi-level governance interview
- `/software-architecture:place` — placement fit check for a new capability
- `/software-architecture:adopt` — draft a technology-adoption ADR from the configured radars
- `/software-architecture:adr-audit` — review a repository's ADRs as one portfolio (scope, lifecycle, higher-level ADRs)

### 4 Agents

- `adr-historian` (Sonnet) — searches prior ADRs across configured repos
- `fitness-author` (Sonnet, worktree-isolated) — scaffolds new fitness functions
- `architecture-reviewer` (Opus) — structured architectural review
- `adr-reviewer` (Sonnet) — reviews ADR documents: scope, feature smell, anatomy, lifecycle, higher-level citations, radar evidence

### 11 Hooks (opt-out via `SA_PLUGIN_HOOKS`)

| Hook | Event | Purpose |
|---|---|---|
| 1 | `SessionStart` | ADR + radar orientation |
| 2 | `UserPromptSubmit` | Architectural decision-language detector |
| 3 | `PreToolUse` (dep files) | Radar ring enforcement |
| 4 | `Stop` | End-of-session decision sweep reminder |
| 5 | `PreToolUse` (ExitPlanMode) | Architectural review before plan submission |
| 6 | `PostToolUse` (Read, Bash) | Records reads of STRATEGY.md, QUALITY.md and ARCHITECTURE.md for this session |
| 7 | `PreToolUse` (Write, Edit, NotebookEdit, Bash) | Warns before the first change when those governing documents are missing or unread |
| 8 | `PreToolUse` (Skill), `UserPromptSubmit` | Adds STRATEGY.md Boundaries and Key metrics when ce-work, ce-debug, ce-code-review or lfg starts |
| 9 | `PreToolUse` (Write of a new capability file) | Placement fit check reminder |
| 10 | `PreToolUse` (Write or Edit of an ADR file, `adr new`) | ADR scope test, lifecycle rules, and higher-level ADRs in Context Sources order |
| 11 | `PostToolUse` (Write or Edit of an ADR file) | Ledger check: runs the ADR lifecycle fitness rules on the file just written and returns the findings |

Hooks 6 to 11 only warn; none of them blocks a call (ADR-0005, ADR-0006, SAE-027).

### 1 Fitness function

- `fitness/adr-lifecycle.mjs` — checks every ADR's mechanical rules (dated
  status, `Provenance:` naming a GitHub issue, Productboard entity or
  GlassFrog project, required sections, two-way supersession links). The
  severity follows the lifecycle: Proposed is info, newly Accepted warns, and
  Accepted fails once the curing period (default 30 days) has passed
  (ADR-0009). Run it in a consumer repo's CI with
  `node <plugin>/fitness/adr-lifecycle.mjs --since <adoption date>`.
  `--file <path>` checks one ADR and prints nothing when it is clean; Hook 11
  uses it to return the findings right after the agent writes an ADR.

### 1 Compound Pack

- `packs/repo-anchors/` — rules that make [compound-engineering](https://github.com/EveryInc/compound-engineering-plugin) planning and
  review cite the repository's STRATEGY.md Boundaries and Key metrics and its
  QUALITY.md requirements. See its [README](packs/repo-anchors/README.md).

## Installation

Add the Integral Productivity Labs marketplace, then install:

```
/plugin marketplace add Integral-Productivity/marketplace-labs
/plugin install software-architecture@integral-productivity-labs
```

Or clone the repo and add it as a local plugin path. See the
[Claude Code plugin docs](https://docs.claude.com/en/docs/claude-code/plugins)
for the current install mechanics.

## Setup

After installation, run the setup interview to establish the governance
routing for your repo:

```
/software-architecture:context
```

This produces `ARCHITECTURE.md` at the repo root, which the
`adr-historian` agent reads to find prior decisions. Its optional
`## Context Sources` table lists the repositories whose ADRs this one must
read, in load order (slowest, widest level first), each `binding` or
`advisory`, with a revolt channel for upstream proposals. Hook 10 and the
`adr-historian` agent read it (ADR-0006). An optional `## Radar Sources`
table lists the radars (org radar file, radar service, Thoughtworks) that
technology-adoption ADRs are drafted from (ADR-0007).

### Configuring a custom Technology Radar (optional)

If your org maintains its own Technology Radar, point the plugin at it by
setting `SA_RADAR_PATH` to the radar markdown file:

```
export SA_RADAR_PATH="$HOME/path/to/your-org/architecture-standards/docs/tech-context/radar.md"
```

The radar-aware hooks (SessionStart orientation, dependency-ring
enforcement) read this path at runtime and degrade gracefully when it's
unset. Record the same location in `ARCHITECTURE.md` so the skills and
agents can find it too.

### Configuring governing-document anchors (optional)

Hooks 6 to 8 check that an agent has read a repository's governing documents
(STRATEGY.md, QUALITY.md and, when present, ARCHITECTURE.md) before it changes
the repository. The change gate (hook 7) acts only in repositories whose
`origin` remote owner you list:

```
export SA_ANCHORS_OWNERS="your-org,your-user"   # comma-separated, case-insensitive
export SA_ANCHORS_OWNERS="*"                     # every repository
```

When `SA_ANCHORS_OWNERS` is unset, the gate is silent. The skill-start
reminder (hook 8) needs no owner list: it fires only in a repository that
already has STRATEGY.md or QUALITY.md.

- **Opt a repository out:** add an empty `.anchors-opt-out` file at its root.
- **Evidence log:** hooks 6 to 8 append one tab-separated line per event
  (`warn`, `pass`, `read-after-warn`, `remind`) to
  `${XDG_STATE_HOME:-~/.local/state}/software-architecture/anchors.log`. Set
  `SA_ANCHORS_LOG` to another path (for example a persisted path in a cloud
  container), or to `off`. No hook reads the log.
- **Evidence over OpenTelemetry (optional):** set `SA_ANCHORS_OTLP` to an
  OTLP/HTTP base URL (the hooks post to `<url>/v1/logs`) to also send each
  evidence event as one OTLP log record (`service.name=software-architecture`,
  attributes `anchors.event`, `anchors.repo.owner`, `anchors.repo.name`,
  `anchors.tool`, `anchors.missing`, `anchors.unread`). Unset or `off` sends
  nothing. The plugin names no endpoint and holds no credential: authenticate
  through an egress proxy that injects it, or set `SA_ANCHORS_OTLP_HEADERS`
  to `Name=value` pairs separated by commas. The send runs in one background
  `curl` with a 2-second limit and never delays or fails a hook; without
  `curl` it is skipped. The file log is written first, as before.

## Disabling individual hooks

Set the environment variable `SA_PLUGIN_HOOKS` to a comma-separated list
of enabled hook short-names:

| Short name | Hook |
|---|---|
| `session` | SessionStart orientation |
| `prompt` | Decision-language detector |
| `deps` | Dependency / radar enforcement |
| `stop` | End-of-session reminder (at most once per session) |
| `planreview` | Pre-plan architectural review |
| `anchors` | Governing-document read tracker and change gate |
| `anchors-reminder` | Skill-start anchor reminder |
| `placement` | Placement fit check reminder |
| `adr` | ADR file trigger (scope, lifecycle, Context Sources) |
| `adr-ledger` | ADR ledger check after a write (lifecycle fitness rules on that file) |

Example: `export SA_PLUGIN_HOOKS=session,prompt,deps` (disables stop,
planreview, anchors, anchors-reminder, placement, adr and adr-ledger).

When the variable is unset, all hooks are enabled.

To silence one session only, start it with the variable set, for example
`SA_PLUGIN_HOOKS=none claude`.

The `stop` reminder is shown to you (not sent to the agent) once per
session, the first time a turn ends in a git worktree with uncommitted
changes. Claude Code runs Stop hooks after every turn; a marker under
`$TMPDIR/sa-stop/` keyed on the session id keeps later turns quiet. If the
plugin is installed from two sources (for example a marketplace and a
claude.ai sync), both copies share that marker, so you still see one
reminder. Running two copies is still worth fixing: every other hook runs
twice too. Remove one with `/plugin` and check the version you keep is
current.

## Philosophy

The plugin is opinionated about three things:

1. **Everything is a trade-off** (Ford, *Hard Parts*). Decisions are
   conditional on the characteristics prioritized. ADRs capture the
   conditions.
2. **Architecture is a hypothesis** (Ford et al., *Building Evolutionary
   Architectures*). Fitness functions are the experiments that test
   whether the hypothesis still holds.
3. **Decisions live at the right level** (this plugin's framework).
   Enterprise / Platform / System / Service / Code each have their own
   ADR home; mis-routed decisions cause drift.

## Related plugins (delegated to)

- [superpowers](https://github.com/obra/superpowers) `test-driven-development` — inner-loop TDD (we wrap, not duplicate)
- [superpowers](https://github.com/obra/superpowers) `receiving-code-review`, `requesting-code-review` — review *mechanics*
- [lean-management](https://github.com/Integral-Productivity/lean-management-claude-plugin) — day-to-day operational discipline
- [self-org](https://github.com/Integral-Productivity/self-org-claude-plugin) — Holacracy governance circles

## Bring your own standards repos

This plugin's governance model routes decisions to *your* org's repos. It
reads where those live from an `ARCHITECTURE.md` at your repo root, produced
by the `/software-architecture:context` setup interview:

- An **enterprise / cross-cutting** standards repo — your canonical Technology
  Radar and org-wide ADRs.
- A **platform / DevOps** repo — CI/DevOps ADRs.

Neither is required to use the plugin; the model degrades gracefully when a
level is absent.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
