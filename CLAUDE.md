# Workboard

Temporary project name. A local, single-user application: Symfony 7.4 LTS on
FrankenPHP (classic mode), PostgreSQL, Doctrine, React, TypeScript, Vite.
Commands and fresh-worktree setup are in `ENVIRONMENT.md`.

- PHP in `src/`, tests in `tests/`. React in `assets/`, tests in
  `assets/tests/` or next to the source.
- Never commit secrets. Local overrides go in `.env.local`.
- Published ports bind to 127.0.0.1 only.

## Agentic factory (PR flow)

- The user starts the flow with `/pr-flow <idea or request>`. The `pr-flow` skill is the only
  orchestrator: PRD, tickets, one branch and one PR per ticket, CI, review,
  gated merge.
- `.agentic-kit/tools/pod.py` owns ticket state, budgets and merge
  decisions. Do what it permits next (`pod.py status`); when it refuses or
  escalates, give the user its reason and the decision it asks for. Never
  work around it, reset a budget or retry an escalation on your own.
- Roles: `product`, `planner`, `implementer` (a fresh one with a repair
  brief fixes), `reviewer`; `spec-critic` only for ambiguous or high-risk
  specifications; `product-designer` only for new or substantially changed UI;
  `platform-engineer` for environment failures.
- Agents run only the ticket's focused tests. CI runs the full suite on
  every PR update. No code review before CI passes on a ready PR.
- Never push, merge or edit the policy, CI or protected paths.
- Project conventions in this file and in `docs/adr/` override the generic
  skills.
