---
# One ticket for the PR flow (`pr-flow`). The file name is `<id>.md`.
# Write the definition fields only. `pod.py` fills in the state fields
# (branch, worktree, pr, head_commit, attempts, reviews ...) itself.
id: T1                       # letters, digits, - and _; not ending in -r<n> or -int
title: <imperative title>
type: feature                # feature | bugfix | refactor | infrastructure | spike | docs
epic: <feature or project slug>
goal: <behaviour delivered or outcome proved, in one or two sentences>
depends_on: []               # ticket IDs that must be done first
parent: null                 # Story id when this is a Task; the parent is then not a ticket
exclusions: [<what is out of scope>]
constraints: [<known constraint, or "none known">]
spec: {path: docs/work/<project>/prd.md, digest: <sha256 of the approved file>}
risk: low                    # low | medium | high (high needs an approving GitHub review)
touches:                     # paths or modules expected to change; keep tickets that run together disjoint
  - src/flags/
  - tests/flags/
covers: [AC-1]               # criteria IDs from the brief or PRD; [] for pure technical tickets
skills: [test-first, software-design]
languages: [python]
tests:                       # permitted selectors; runner ids come from .agentic-kit/policy.json
  - {runner: pytest, file: tests/flags/test_flags.py, ac: [AC-1]}
  # - {runner: go, package: ./internal/flags, filter: ^TestFlagOff$, ac: [AC-1]}
# alternative_evidence: {reason: <why no test fits>, method: <what proves it>}
security_trigger: false      # true if it touches a trigger area in the security skill
read_first:                  # optional: ADRs, spike verdicts, design sections
  - docs/adr/0003-flag-storage.md
---
# Details

Anything the implementer needs beyond the fields above: pointers to the
design section, the exact input and output examples at each edge (see
`spec-writing`), and what is out of scope.

A `spike` ticket commits only its verdict file (`docs/work/<epic>/spikes/<id>.md`)
and no code, so its pull request can merge like any other.
