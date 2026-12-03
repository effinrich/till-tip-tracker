---
name: agent-harness
description: Install and run an architect → implementer → QA agent loop with an exit-code quality gate and a CI guard that fails PRs which loosen lint, type, test or coverage settings. Use when the user wants to add an agent harness, quality gates, or anti-gate-loosening CI to a repo, or asks to run a feature through the harness loop.
---

# agent-harness

Done is decided by commands, not by an agent saying so.

## Install into a repo

From the repo root:

```sh
npx @forgekit.cloud/agent-harness
```

It copies files in and never overwrites existing ones; it prints each skipped file. Then:

1. Set `gates` in `harness.config.json` to the repo's real lint, typecheck and test commands. Read `package.json` (or the stack's equivalent) to find them; do not invent scripts.
2. Fill in `## Surfaces` and `## Contracts` in `HARNESS.md` from the live tree.
3. If `.claude/settings.json` was skipped, merge its `PreToolUse` hook into the existing file.
4. Edit the install step in `.github/workflows/gates.yml` for the repo's package manager.
5. Run `node scripts/verify-gates.mjs` and report the verdict and exit codes.

Tell the user to create the `gate-change-approved` label and mark the `gates` and `gate-loosening` checks required. Those are GitHub settings you should not change without asking.

## Run a feature through the loop

Follow `HARNESS.md` in the repo: `harness-architect` scopes, `harness-implementer` edits, `harness-qa` checks contracts and runs the gate. One fix round, then stop and report.

## Rules

- Never write `_workspace/gates.json`. Only `scripts/verify-gates.mjs` writes it; a hook blocks other writes.
- Never weaken a gate (remove a command, disable a rule, skip a test, lower coverage) to make it pass. Fix the code. CI fails such PRs unless a human approves them.
- A skipped check is not a pass. Say what was skipped and why.

Full docs: <https://github.com/effinrich/agent-harness>
