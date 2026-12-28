#!/usr/bin/env python3
"""Validate a feature's tasks.yaml before any agent acts on it.

Usage:
    python3 validate_tasks.py docs/work/<slug> [--skills-dir DIR ...]
    python3 validate_tasks.py --brief-digest docs/work/<slug>/brief.md
        prints the SHA-256 of brief part 1, recorded as brief_part1_sha256

Exit codes:
    0  the plan is valid
    1  the plan is invalid (diagnostics printed, one per line, prefixed "  - ")
    2  usage error, missing file, or missing dependency (Git or PyYAML)
    3  internal error in the validator (a bug; please report)

Validation runs in four phases; each phase only sees input that passed
the previous one, so malformed input produces diagnostics, not crashes:
    1. schema    required fields, types, allowed values
    2. semantic  IDs, skills per task type, languages, criteria coverage
    3. graph     dependencies, cycles, parallel limits, overlapping work
    4. state     dependency states, retry budgets, completion evidence

Requires Git, Python 3.10+ and PyYAML (kit tooling only, not a project runtime
dependency). Without installing PyYAML:
    uv run --with pyyaml python3 validate_tasks.py docs/work/<slug>
"""
from __future__ import annotations

import argparse
import hashlib
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover
    print("PyYAML is required: pip install pyyaml, or "
          "uv run --with pyyaml python3 validate_tasks.py ...", file=sys.stderr)
    sys.exit(2)

TYPES = {"feature", "bugfix", "refactor", "infrastructure", "spike", "docs"}
STATES = {"ready", "implementing", "checking", "reviewing", "awaiting-manual",
          "integrating", "done", "blocked", "needs-decision", "recovering",
          "investigating", "replanning", "reopened", "needs-revalidation"}
ACTIVE = {"implementing", "checking", "reviewing", "awaiting-manual",
          "integrating", "recovering", "investigating"}
REVIEWED_STATES = {"reviewing", "awaiting-manual", "integrating"}
NEEDS_DEPS_DONE = ACTIVE | {"done"}
REQUIRED_SKILL_BY_TYPE = {
    "feature": "test-first",
    "bugfix": "test-first",
    "refactor": "refactoring",
    "infrastructure": "container-environment",
    "spike": "planning",
}
DEFAULT_BUDGETS = {"max_attempts": 3, "additional_attempts_granted": 0,
                   "max_integration_attempts": 2,
                   "additional_integration_attempts_granted": 0}
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
AC_RE = re.compile(r"\bAC-\d+\b")

STR_LISTS = ("languages", "covers", "touches", "depends_on", "skills",
             "verification", "manual_checks")
REQUIRED_STR = ("title", "type", "goal", "state")
NON_NEG_INTS = ("attempts", "integration_attempts", *DEFAULT_BUDGETS)
OPTIONAL_STR = ("branch", "worktree", "compose_project", "base_commit",
                "review_base_commit", "head_commit", "verdict", "notes")


class Plan:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.tasks: dict[str, dict] = {}

    def err(self, msg: str) -> None:
        self.errors.append(msg)


# ---------------------------------------------------------------- phase 1
def meaningful(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip()) and "\x00" not in value


def phase_schema(raw: object, plan: Plan) -> dict | None:
    if not isinstance(raw, dict):
        plan.err("schema: top level must be a mapping")
        return None
    top = {"feature": str, "brief": str, "feature_branch": str,
           "target_branch": str, "max_parallel": int, "tasks": list}
    ok = True
    for key, typ in top.items():
        if key not in raw:
            plan.err(f"schema: missing top-level field '{key}'")
            ok = False
        elif not isinstance(raw[key], typ) or isinstance(raw[key], bool):
            plan.err(f"schema: '{key}' must be {typ.__name__}")
            ok = False
    if not ok:
        return None
    for field in ("feature", "brief", "feature_branch", "target_branch"):
        if not meaningful(raw[field]):
            plan.err(f"schema: '{field}' must be a non-empty string")
    sha = raw.get("brief_part1_sha256")
    if sha is not None and not (isinstance(sha, str) and re.fullmatch(r"[0-9a-f]{64}", sha)):
        plan.err("schema: brief_part1_sha256 must be a lowercase SHA-256 hex digest or null")
    if raw.get("preparation_commit") is not None and not meaningful(raw["preparation_commit"]):
        plan.err("schema: preparation_commit must be a non-empty string or null")
    if raw["max_parallel"] < 1:
        plan.err("schema: max_parallel must be >= 1")
    for key in ("uncovered_criteria", "brief_issues"):
        if key in raw and raw[key] is not None and not isinstance(raw[key], list):
            plan.err(f"schema: '{key}' must be a list")

    uncovered = raw.get("uncovered_criteria")
    if isinstance(uncovered, list):
        for item in uncovered:
            if not isinstance(item, dict) or not meaningful(item.get("id")) or not meaningful(item.get("reason")):
                plan.err("schema: uncovered_criteria entries require an id and reason")
    if not raw["tasks"]:
        plan.err("schema: tasks must not be empty")
    for i, t in enumerate(raw["tasks"]):
        where = f"task #{i + 1}"
        if not isinstance(t, dict):
            plan.err(f"schema: {where}: must be a mapping")
            continue
        if "id" not in t or not isinstance(t["id"], (str, int)) or isinstance(t["id"], bool):
            plan.err(f"schema: {where}: missing or invalid 'id'")
            continue
        tid = str(t["id"])
        where = f"task {tid}"
        bad = False
        for f in REQUIRED_STR:
            if not meaningful(t.get(f)):
                plan.err(f"schema: {where}: '{f}' must be a non-empty string")
                bad = True
        for f in STR_LISTS:
            v = t.get(f)
            if not isinstance(v, list) or not all(
                meaningful(x) or (f == "depends_on" and type(x) is int) for x in v
            ):
                plan.err(f"schema: {where}: '{f}' must be a list of strings with non-empty values")
                bad = True
        if not isinstance(t.get("security_trigger"), bool):
            plan.err(f"schema: {where}: 'security_trigger' must be true or false")
            bad = True
        for f in NON_NEG_INTS:
            v = t.get(f, DEFAULT_BUDGETS.get(f, 0))
            if f == "attempts" and "attempts" not in t:
                plan.err(f"schema: {where}: missing 'attempts'")
                bad = True
            elif not isinstance(v, int) or isinstance(v, bool) or v < 0:
                plan.err(f"schema: {where}: '{f}' must be a non-negative integer")
                bad = True
        for f in OPTIONAL_STR:
            if t.get(f) is not None and not isinstance(t[f], str):
                plan.err(f"schema: {where}: '{f}' must be a string or null")
                bad = True
        for field in ("reviews", "evidence", "read_first"):
            paths = t.get(field, [])
            if not isinstance(paths, list) or not all(meaningful(path) for path in paths):
                plan.err(f"schema: {where}: '{field}' must be a list of non-empty paths")
                bad = True
        if isinstance(t.get("type"), str) and t["type"] not in TYPES:
            plan.err(f"schema: {where}: unknown type '{t['type']}'")
            bad = True
        if isinstance(t.get("state"), str) and t["state"] not in STATES:
            plan.err(f"schema: {where}: unknown state '{t['state']}'")
            bad = True
        if tid in plan.tasks:
            plan.err(f"schema: {where}: duplicate id")
            continue
        if not bad:
            norm = dict(t)
            norm["id"] = tid
            for f in STR_LISTS:
                norm[f] = [str(x) for x in t[f]]
            for f, d in DEFAULT_BUDGETS.items():
                norm.setdefault(f, d)
            norm.setdefault("integration_attempts", 0)
            norm["reviews"] = t.get("reviews") or []
            plan.tasks[tid] = norm
    return raw


# ---------------------------------------------------------------- phase 2
def known_skills(dirs: list[Path]) -> set[str]:
    return {p.parent.name for d in dirs for p in d.glob("*/SKILL.md")}


def brief_part1(brief: Path) -> str:
    return brief.read_text(encoding="utf-8").split("## Part 2", 1)[0]


def brief_criteria(brief: Path) -> set[str]:
    return set(AC_RE.findall(brief_part1(brief)))


def repository_root(folder: Path) -> Path:
    folder = folder.resolve()
    for parent in (folder, *folder.parents):
        if (parent / ".git").exists():
            return parent
    return Path.cwd().resolve()


def check_file(root: Path, name: str, plan: Plan, label: str) -> Path | None:
    try:
        path = (root / name).resolve()
        if path.is_relative_to(root) and path.is_file() and path.stat().st_size > 0:
            return path
    except (OSError, RuntimeError, ValueError):
        pass
    plan.err(f"semantic: {label} missing, empty or outside repository: {name}")
    return None


def check_commit(root: Path, value: str, plan: Plan, label: str) -> None:
    if re.fullmatch(r"[a-fA-F0-9]{4,64}", value):
        result = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--verify", "--quiet", value + "^{commit}"],
            capture_output=True,
        )
        if result.returncode == 0:
            return
    plan.err(f"semantic: {label} must identify an existing Git commit: {value}")


def check_review(path: Path, task: dict, plan: Plan) -> None:
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeError):
        plan.err(f"semantic: {path} must be readable UTF-8")
        return
    expected = f"{task['review_base_commit']}..{task['head_commit']}"
    # Older orchestrators saved introductory text with the report.
    headers = [i for i, line in enumerate(lines) if line.lstrip().startswith("# Review:")]
    if len(headers) == 1 and sum(line.lstrip().startswith("Verdict:") for line in lines) == 1:
        lines = lines[headers[0]:]
    else:
        lines = []
    if (len(lines) < 3 or not lines[0].startswith(f"# Review: {task['id']},")
            or not lines[1].rstrip().endswith(f"Range: {expected}")
            or lines[2].strip() != "Verdict: PASS"):
        plan.err(f"semantic: task {task['id']} needs a matching PASS review for {expected}")


def phase_semantic(raw: dict, plan: Plan, root: Path, skills: set[str]) -> None:
    if raw.get("preparation_commit"):
        check_commit(root, raw["preparation_commit"], plan, "preparation_commit")
    slug = raw["feature"]
    if raw["feature_branch"] != f"feature/{slug}":
        plan.err(f"semantic: feature_branch must be 'feature/{slug}'")
    if not skills:
        plan.err("semantic: no installed skills found (.claude/skills or .agents/skills)")
    for tid, t in plan.tasks.items():
        where = f"task {tid}"
        if not ID_RE.match(tid):
            plan.err(f"semantic: {where}: id must match {ID_RE.pattern} (used in branch and slot names)")
        need = REQUIRED_SKILL_BY_TYPE.get(t["type"])
        if need and need not in t["skills"]:
            plan.err(f"semantic: {where}: type '{t['type']}' requires skill '{need}'")
        if skills:
            for s in t["skills"]:
                if s not in skills:
                    plan.err(f"semantic: {where}: unknown skill '{s}'")
        for lang in t["languages"]:
            ls = f"lang-{lang}"
            if skills and ls not in skills:
                plan.err(f"semantic: {where}: no language skill '{ls}' for language '{lang}'")
            elif ls not in t["skills"]:
                plan.err(f"semantic: {where}: language '{lang}' listed but '{ls}' not in skills")
        if t["type"] != "spike" and not t["verification"]:
            plan.err(f"semantic: {where}: verification commands required for type '{t['type']}'")
        if t["type"] not in {"spike", "docs"} and not t["touches"]:
            plan.err(f"semantic: {where}: touches must list the paths the task changes")

        for field in ("base_commit", "review_base_commit", "head_commit"):
            if t.get(field) is not None:
                check_commit(root, t[field], plan, f"{where} {field}")
        evidence = set()
        for name in t.get("evidence", []):
            path = check_file(root, name, plan, f"{where} evidence")
            if path:
                evidence.add(path)
        for report in t["reviews"]:
            path = check_file(root, report, plan, f"{where} review")
            if path in evidence:
                plan.err(f"semantic: {where} review also listed as evidence: {report}")
            if (path and report == t["reviews"][-1] and t["type"] != "spike"
                    and t["state"] in {"done", "needs-revalidation", "integrating", "awaiting-manual"}
                    and t.get("review_base_commit") and t.get("head_commit")):
                check_review(path, t, plan)
        if t.get("verdict") is not None:
            check_file(root, t["verdict"], plan, f"{where} verdict")

    brief = check_file(root, raw["brief"], plan, "brief")
    if brief is None:
        return
    try:
        criteria = brief_criteria(brief)
        part1 = brief_part1(brief)
    except (OSError, UnicodeError):
        plan.err("semantic: brief must be readable UTF-8")
        return
    sha = raw.get("brief_part1_sha256")
    if sha and hashlib.sha256(part1.encode("utf-8")).hexdigest() != sha:
        plan.err("semantic: brief part 1 changed since approval (brief_part1_sha256); "
                 "use the change protocol and record the new digest")
    covered = {c for t in plan.tasks.values() for c in t["covers"]}
    listed = {str(u.get("id")) for u in (raw.get("uncovered_criteria") or []) if isinstance(u, dict)}
    for c in sorted(covered - criteria):
        plan.err(f"semantic: criterion {c} is covered by a task but not defined in brief part 1")
    for c in sorted(criteria - covered - listed):
        plan.err(f"semantic: criterion {c} is neither covered by a task nor listed in uncovered_criteria")


# ---------------------------------------------------------------- phase 3
def find_cycle(graph: dict[str, list[str]]) -> list[str] | None:
    colour = {n: 0 for n in graph}
    stack: list[str] = []

    def visit(n: str) -> list[str] | None:
        colour[n] = 1
        stack.append(n)
        for m in graph[n]:
            if m not in colour:
                continue
            if colour[m] == 1:
                return stack[stack.index(m):] + [m]
            if colour[m] == 0 and (c := visit(m)):
                return c
        stack.pop()
        colour[n] = 2
        return None

    for n in graph:
        if colour[n] == 0 and (c := visit(n)):
            return c
    return None


def overlaps(a: str, b: str) -> bool:
    a, b = a.rstrip("/"), b.rstrip("/")
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def phase_graph(raw: dict, plan: Plan) -> None:
    graph = {tid: t["depends_on"] for tid, t in plan.tasks.items()}
    for tid, deps in graph.items():
        for d in deps:
            if d == tid:
                plan.err(f"graph: task {tid}: depends on itself")
            elif d not in plan.tasks:
                plan.err(f"graph: task {tid}: depends on unknown task '{d}'")
    cycle = find_cycle(graph)
    if cycle:
        plan.err("graph: dependency cycle: " + " -> ".join(cycle))
    active = [t for t in plan.tasks.values() if t["state"] in ACTIVE]
    if len(active) > raw["max_parallel"]:
        plan.err(f"graph: {len(active)} active tasks exceed max_parallel={raw['max_parallel']}")
    for i, a in enumerate(active):
        for b in active[i + 1:]:
            for pa in a["touches"]:
                for pb in b["touches"]:
                    if overlaps(pa, pb):
                        plan.err(f"graph: tasks {a['id']} and {b['id']} are active together "
                                 f"but both touch '{pa}' / '{pb}'")


# ---------------------------------------------------------------- phase 4
def phase_state(plan: Plan) -> None:
    tasks = plan.tasks
    for tid, t in tasks.items():
        where = f"task {tid}"
        st = t["state"]
        if st in NEEDS_DEPS_DONE:
            for d in t["depends_on"]:
                if tasks[d]["state"] != "done":
                    hint = (" (a completed task whose dependency changed must be "
                            "'needs-revalidation')") if st == "done" else ""
                    plan.err(f"state: {where}: state '{st}' but dependency {d} is "
                             f"'{tasks[d]['state']}'{hint}")
        limit = t["max_attempts"] + t["additional_attempts_granted"]
        if t["attempts"] > limit and st != "needs-decision":
            plan.err(f"state: {where}: {t['attempts']} attempts exceed the budget of {limit}; "
                     "state must be needs-decision until the user grants more")
        ilimit = t["max_integration_attempts"] + t["additional_integration_attempts_granted"]
        if t["integration_attempts"] > ilimit and st != "needs-decision":
            plan.err(f"state: {where}: {t['integration_attempts']} integration attempts exceed "
                     f"the budget of {ilimit}; state must be needs-decision")
        if st in ACTIVE and not t.get("branch") and t["type"] != "spike":
            plan.err(f"state: {where}: active state '{st}' requires a branch")
        if st in REVIEWED_STATES and not (t.get("head_commit") and t.get("review_base_commit")):
            plan.err(f"state: {where}: state '{st}' requires head_commit and review_base_commit")
        if st in {"done", "needs-revalidation", "awaiting-manual", "integrating"}:
            if t["type"] == "spike":
                if not t.get("verdict"):
                    plan.err(f"state: {where}: completed spike requires a verdict path")
            else:
                if not t.get("head_commit") or not t.get("review_base_commit"):
                    plan.err(f"state: {where}: completed task requires head_commit and review_base_commit (implementation evidence)")
                if not t["reviews"]:
                    plan.err(f"state: {where}: task requires at least one saved review")


# ---------------------------------------------------------------- driver
def find_skill_dirs(start: Path, extra: list[str]) -> list[Path]:
    dirs = [Path(d) for d in extra]
    for parent in [start, *start.parents]:
        for rel in (".claude/skills", ".agents/skills"):
            if (parent / rel).is_dir():
                dirs.append(parent / rel)
        if (parent / ".git").exists():
            break
    for rel in (".claude/skills", ".agents/skills"):
        if (Path.home() / rel).is_dir():
            dirs.append(Path.home() / rel)
    return dirs


def validate(folder: Path, skill_dirs: list[Path]) -> list[str]:
    plan = Plan()
    path = folder / "tasks.yaml"
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (yaml.YAMLError, UnicodeError, OSError) as exc:
        return [f"schema: invalid YAML: {exc}"]
    top = phase_schema(raw, plan)
    if top is None or plan.errors:
        return plan.errors
    phase_semantic(top, plan, repository_root(folder), known_skills(skill_dirs))
    if plan.errors:
        return plan.errors
    phase_graph(top, plan)
    if not plan.errors:
        phase_state(plan)
    return plan.errors


def main() -> int:
    ap = argparse.ArgumentParser(description="Validate tasks.yaml for the agentic workflow.")
    ap.add_argument("folder", nargs="?", help="feature folder, e.g. docs/work/<slug>")
    ap.add_argument("--brief-digest", metavar="BRIEF",
                    help="print the SHA-256 of the brief's part 1 and exit")
    ap.add_argument("--skills-dir", action="append", default=[],
                    help="extra directory containing skills (repeatable)")
    args = ap.parse_args()
    if args.brief_digest:
        try:
            part1 = brief_part1(Path(args.brief_digest))
        except (OSError, UnicodeError) as exc:
            print(f"cannot read brief: {exc}", file=sys.stderr)
            return 2
        print(hashlib.sha256(part1.encode("utf-8")).hexdigest())
        return 0
    if not args.folder:
        ap.print_usage(sys.stderr)
        return 2
    folder = Path(args.folder)
    if not (folder / "tasks.yaml").is_file():
        print(f"not found: {folder / 'tasks.yaml'}", file=sys.stderr)
        return 2
    if shutil.which("git") is None:
        print("missing dependency: git is required on PATH", file=sys.stderr)
        return 2
    errors = validate(folder, find_skill_dirs(folder.resolve(), args.skills_dir))
    if errors:
        print(f"INVALID: {len(errors)} problem(s) in {folder / 'tasks.yaml'}")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"OK: {folder / 'tasks.yaml'}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except Exception as exc:  # pragma: no cover
        print(f"internal error in validator: {exc!r}", file=sys.stderr)
        sys.exit(3)
