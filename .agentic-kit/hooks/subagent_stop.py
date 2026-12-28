#!/usr/bin/env python3
"""SubagentStop gate for the agentic workflow (Claude Code).

Sends a kit role back to work, once, when its final message does not have
the shape the orchestrator needs: a status line, and for an implementer
reporting DONE, a commit range and a passing `make check` (in the PR flow,
the ticket's own verification: CI runs the rest). The orchestrator
still runs the checks itself (state machine, "checking"); this gate only
stops an agent from returning an answer the orchestrator cannot act on.

Input: hook JSON on stdin (agent_type, last_assistant_message,
stop_hook_active). Output: {"decision": "block", "reason": ...} to send the
agent back, or nothing to let it stop. Never blocks twice in a row
(stop_hook_active), so a check that can never pass cannot hang the session.
"""
from __future__ import annotations

import json
import re
import sys

STATUS = r"^Status:\s*(DONE|BLOCKED|GATE_REQUIRED|QUESTION)\b"
STATUS_LABEL = "a 'Status: DONE | BLOCKED | GATE_REQUIRED | QUESTION' line"
# role -> [(pattern, what is missing, in words)], and the advice for that role
RULES = {
    "implementer": [(STATUS, STATUS_LABEL)],
    "platform-engineer": [(STATUS, STATUS_LABEL)],
    "planner": [(STATUS, STATUS_LABEL)],
    "product": [(STATUS, STATUS_LABEL)],
    "integrator": [(r"^Result:\s*(PASS|FAIL|CONFLICT|CANNOT_RUN)\b",
                    "a 'Result: PASS | FAIL | CONFLICT | CANNOT_RUN' line")],
    "reviewer": [(r"^# Review:", "the '# Review: <task>' heading"),
                 (r"^Verdict:\s*(PASS|CHANGES_REQUIRED|BLOCKED)\s*$",
                  "a 'Verdict: PASS | CHANGES_REQUIRED | BLOCKED' line")],
    "spec-critic": [(r"^# Spec review:", "the '# Spec review: <slug>, round <n>' heading"),
                    (r"^Readiness:\s*(READY|QUESTIONS)\s*$", "a 'Readiness: READY | QUESTIONS' line")],
}
ADVICE = {
    "implementer": "If a check fails or cannot run, your status is BLOCKED, not DONE.",
    "platform-engineer": "If a check fails or cannot run, your status is BLOCKED, not DONE.",
    "integrator": "If a command cannot run, the result is CANNOT_RUN.",
    "reviewer": "A review level you could not complete makes the verdict BLOCKED.",
}
DONE_NEEDS = {
    "implementer": [(r"^Commits:\s*\S+\.\.\S+", "a 'Commits: <base>..<head>' line"),
                    (r"(make check|ticket verification)\s*->\s*pass",
                     "'make check -> pass' (or, in the PR flow, 'ticket verification -> pass') under Commands run")],
}


def json_report(message: str) -> bool:
    """Shape only; this hook is a format aid, never the record of a review."""
    fenced = re.search(r"```(?:json)?\s*\n(\{.*\})\s*\n```", message, re.S)
    try:
        data = json.loads(fenced.group(1) if fenced else message)
    except ValueError:
        return False
    return isinstance(data, dict) and {"reservation", "verdict"} <= set(data) \
        and data["verdict"] in ("PASS", "CHANGES_REQUIRED", "BLOCKED")


def main() -> int:
    try:
        data = json.load(sys.stdin)
    except (ValueError, OSError):
        return 0
    agent = data.get("agent_type") or ""
    if agent not in RULES or data.get("stop_hook_active"):
        return 0
    message = data.get("last_assistant_message") or ""
    if agent == "reviewer" and json_report(message):
        return 0  # factory profile: pod.py report validates the structured report
    missing = [label for p, label in RULES[agent] if not re.search(p, message, re.M)]
    status = re.search(STATUS, message, re.M)
    if not missing and status and status.group(1) == "DONE":
        missing = [label for p, label in DONE_NEEDS.get(agent, []) if not re.search(p, message, re.M | re.I)]
    if not missing:
        return 0
    reason = ("agentic-kit: your final message is missing " + "; ".join(missing) +
              ". End with the Return block from your agent file (the reviewer's is the report format in the `task-review` skill). " + ADVICE.get(agent, "")).strip()
    print(json.dumps({"decision": "block", "reason": reason}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
