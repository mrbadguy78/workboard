#!/usr/bin/env python3
"""Mechanical git and bookkeeping steps of the task state machine.

The orchestrator decides; this tool does the repeatable part: worktrees,
syncs, review snapshots, integration candidates, promotion, cleanup, and
the matching edits to tasks.yaml and log.md, validated and committed.

Run it from the main checkout, on the feature branch:

    taskgit.py enter start    <slug> <ID> [--no-env]
    taskgit.py enter rework   <slug> <ID> [--no-env] [--log TEXT]
    taskgit.py enter continue <slug> <ID> [--no-env] [--log TEXT]
    taskgit.py sync-done      <slug> <ID>
    taskgit.py record         <slug> <ID> [--state S] [--head] [--set K=V]...
                                          [--append reviews|evidence=PATH]...
                                          [--log TEXT]
    taskgit.py snapshot       <slug> <ID> [--no-env]
    taskgit.py snapshot-drop  <slug> <ID>
    taskgit.py candidate      <slug> <ID>
    taskgit.py promote        <slug> <ID> [--evidence PATH] [--log TEXT]
    taskgit.py drop           <slug> <ID> [--failed] [--log TEXT]

Every command ends with one line, `RESULT: <KEY> ...`, and exits:
    0  done
    1  refused: a precondition failed; nothing was changed
    2  usage error
    3  merge conflict left in the task worktree (rework with the executor)
    4  environment command failed (make slot, setup or up); rolled back

State fields are edited in place (comments and layout stay); the file is
parsed before and after, and any change beyond the requested one is
refused. The result must pass validate_tasks.py or it is rolled back.

Requires Git, Python 3.10+ and PyYAML (like the validator). No other
packages.
"""
from __future__ import annotations

import argparse
import copy
import datetime
import json
import re
import subprocess
import sys
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover
    print("PyYAML is required: pip install pyyaml, or "
          "uv run --with pyyaml python3 taskgit.py ...", file=sys.stderr)
    sys.exit(2)

# ------------------------------------------------------------ state machine
ACTIVE = {"implementing", "checking", "reviewing", "awaiting-manual",
          "integrating", "recovering", "investigating"}
EDGES = {
    "ready": {"implementing"},
    "implementing": {"checking", "blocked", "needs-decision", "recovering"},
    "recovering": {"implementing"},
    "checking": {"reviewing", "implementing", "blocked"},
    "reviewing": {"implementing", "blocked", "awaiting-manual", "integrating"},
    "awaiting-manual": {"integrating", "implementing"},
    "integrating": {"done", "investigating"},
    "investigating": {"implementing", "blocked"},
    "blocked": {"implementing", "ready", "needs-decision"},
    "needs-decision": {"implementing", "replanning"},
    "replanning": {"ready"},
    "done": {"reopened", "needs-revalidation"},
    "reopened": {"implementing"},
    "needs-revalidation": {"done", "reopened"},
}
# Recorded by the dependency-invalidation procedure and by budget limits.
for _state in ACTIVE:
    EDGES[_state] = EDGES[_state] | {"blocked", "needs-decision"}

SCALARS = {"state", "attempts", "additional_attempts_granted",
           "integration_attempts", "additional_integration_attempts_granted",
           "reopen_count", "branch", "worktree", "compose_project",
           "base_commit", "review_base_commit", "head_commit", "verdict"}
LISTS = {"reviews", "evidence"}
INTS = {"attempts", "additional_attempts_granted", "integration_attempts",
        "additional_integration_attempts_granted", "reopen_count"}
PLAIN = re.compile(r"^[A-Za-z][A-Za-z0-9_./-]*$")
YAML_WORDS = {"null", "true", "false", "yes", "no", "on", "off", "y", "n"}

EXIT_REFUSED, EXIT_USAGE, EXIT_CONFLICT, EXIT_ENV = 1, 2, 3, 4


class Refused(Exception):
    """A precondition failed. Nothing was changed."""


# ------------------------------------------------------------------ helpers
def run(cmd: list[str], cwd: Path, check: bool = True) -> subprocess.CompletedProcess:
    proc = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if check and proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip().splitlines()
        raise Refused(f"`{' '.join(cmd)}` failed: {detail[-1] if detail else proc.returncode}")
    return proc


def git(cwd: Path, *args: str, check: bool = True) -> str:
    return run(["git", *args], cwd, check).stdout.strip()


def result(key: str, **fields: object) -> None:
    extra = " ".join(f"{k}={v}" for k, v in fields.items())
    print(f"RESULT: {key}" + (f" {extra}" if extra else ""))


# --------------------------------------------------------- tasks.yaml edits
def yaml_value(key: str, value: object) -> str:
    if value is None:
        return "null"
    if isinstance(value, int):
        return str(value)
    text = str(value)
    if key == "state" or (PLAIN.fullmatch(text) and text.lower() not in YAML_WORDS
                          and not key.endswith("_commit")):
        return text
    return json.dumps(text)  # a JSON string is a valid YAML string


def task_span(lines: list[str], tid: str) -> tuple[int, int]:
    pat = re.compile(rf"""^  - id:\s*["']?{re.escape(tid)}["']?\s*(#.*)?$""")
    start = next((i for i, line in enumerate(lines) if pat.match(line)), None)
    if start is None:
        raise Refused(f"task {tid} not found in tasks.yaml")
    end = len(lines)
    for i in range(start + 1, len(lines)):
        if re.match(r"^  - ", lines[i]) or re.match(r"^\S", lines[i]):
            end = i
            break
    while end > start + 1 and not lines[end - 1].strip():
        end -= 1  # keep the blank line between tasks out of the block
    return start, end


def edit_task(text: str, tid: str, sets: dict[str, object],
              appends: list[tuple[str, str]]) -> str:
    lines = text.split("\n")
    for key, value in sets.items():
        start, end = task_span(lines, tid)
        new = f"    {key}: {yaml_value(key, value)}"
        pat = re.compile(rf"^    {key}:(\s|$)")
        idx = next((i for i in range(start, end) if pat.match(lines[i])), None)
        if idx is None:
            lines.insert(end, new)
        else:
            # Keep a trailing comment (the template lists the states there),
            # unless the old value was quoted.
            old = re.match(rf"^    {key}:\s*(?P<val>[^\s\"'#][^#]*?)?(?P<comment>\s+#.*)?$", lines[idx])
            lines[idx] = new + ((old.group("comment") or "") if old else "")
    for key, path in appends:
        start, end = task_span(lines, tid)
        item = f"      - {path}"
        pat = re.compile(rf"^    {key}:(\s|$)")
        idx = next((i for i in range(start, end) if pat.match(lines[i])), None)
        if idx is None:
            lines[end:end] = [f"    {key}:", item]
        elif re.match(rf"^    {key}:\s*\[\s*\]\s*(#.*)?$", lines[idx]):
            lines[idx:idx + 1] = [f"    {key}:", item]
        elif re.match(rf"^    {key}:\s*(#.*)?$", lines[idx]):
            j = idx + 1
            while j < end and lines[j].startswith("      - "):
                j += 1
            lines.insert(j, item)
        else:
            raise Refused(f"cannot append to {key}: unsupported layout: {lines[idx].strip()}")
    return "\n".join(lines)


def task_of(doc: dict, tid: str) -> dict:
    for task in doc.get("tasks", []):
        if str(task.get("id")) == tid:
            return task
    raise Refused(f"task {tid} not found in tasks.yaml")


def verify_edit(before: str, after: str, tid: str, sets: dict[str, object],
                appends: list[tuple[str, str]]) -> None:
    """The edit must change exactly the requested fields, nothing else."""
    try:
        want = yaml.safe_load(before)
        got = yaml.safe_load(after)
    except yaml.YAMLError as exc:
        raise Refused(f"tasks.yaml would not parse after the edit: {exc}")
    expected = copy.deepcopy(want)
    task = task_of(expected, tid)
    task.update(sets)
    for key, path in appends:
        if not isinstance(task.get(key), list):
            task[key] = []
        task[key].append(path)
    if got != expected:
        raise Refused("edit refused: it would change more than the requested fields")


# ------------------------------------------------------------------ context
class Ctx:
    def __init__(self, slug: str, tid: str | None = None) -> None:
        self.slug, self.tid = slug, tid
        top = run(["git", "rev-parse", "--show-toplevel"], Path.cwd()).stdout.strip()
        self.main = Path(top)
        if Path.cwd().resolve() != self.main.resolve():
            raise Refused("run from the root of the main checkout")
        common = Path(git(self.main, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        if common.parent.resolve() != self.main.resolve():
            raise Refused("run from the main checkout, not from a linked worktree")
        self.feature = f"feature/{slug}"
        self.folder = self.main / "docs" / "work" / slug
        self.tasks_path = self.folder / "tasks.yaml"
        self.log_path = self.folder / "log.md"
        self.state_dir = common / "agentic-kit"
        self.wt_base = self.main.parent / f"{self.main.name}-wt"
        if not self.tasks_path.is_file():
            raise Refused(f"not found: {self.tasks_path}")

    # -- checks
    def require_feature_branch(self) -> None:
        current = git(self.main, "branch", "--show-current")
        if current != self.feature:
            raise Refused(f"main checkout is on '{current}', expected '{self.feature}'")

    def require_clean(self) -> None:
        if git(self.main, "status", "--porcelain", "--untracked-files=normal"):
            raise Refused("main checkout has uncommitted changes: commit workflow state first "
                          "(`taskgit.py record`), agents only see committed files")

    # -- task data
    def doc(self) -> dict:
        return yaml.safe_load(self.tasks_path.read_text(encoding="utf-8"))

    def task(self) -> dict:
        assert self.tid
        return task_of(self.doc(), self.tid)

    def worktree_path(self, suffix: str = "") -> Path:
        return self.wt_base / f"{self.slug}-{self.tid}{suffix}"

    def task_worktree(self) -> Path:
        path = self.task().get("worktree")
        if not path or not Path(path).is_dir():
            raise Refused(f"task {self.tid} has no worktree on disk ({path})")
        return Path(path)

    # -- scratch records kept in the git directory, never in the work tree
    def save(self, name: str, data: dict) -> None:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        (self.state_dir / f"{self.slug}-{self.tid}-{name}.json").write_text(json.dumps(data))

    def load(self, name: str) -> dict | None:
        path = self.state_dir / f"{self.slug}-{self.tid}-{name}.json"
        return json.loads(path.read_text()) if path.is_file() else None

    def forget(self, name: str) -> None:
        (self.state_dir / f"{self.slug}-{self.tid}-{name}.json").unlink(missing_ok=True)

    # -- record: the one place tasks.yaml and log.md change
    def record(self, state: str | None, sets: dict[str, object],
               appends: list[tuple[str, str]], note: str, commit: bool = True) -> str:
        task = self.task()
        old = task["state"]
        if state and state != old:
            allowed = EDGES.get(old, set())
            spike_done = task.get("type") == "spike" and old == "implementing" and state == "done"
            if state not in allowed and not spike_done:
                raise Refused(f"{old} -> {state} is not a transition in the state machine "
                              f"(allowed: {', '.join(sorted(allowed)) or 'none'})")
        if "state" in sets:
            raise Refused("use --state to change the state: it is checked against the state machine")
        changes = dict(sets)
        if state:
            changes["state"] = state
        for key in changes:
            if key not in SCALARS:
                raise Refused(f"'{key}' is not a state field the orchestrator may set")
        for key, _ in appends:
            if key not in LISTS:
                raise Refused(f"cannot append to '{key}' (allowed: {', '.join(sorted(LISTS))})")
        before = self.tasks_path.read_text(encoding="utf-8")
        log_before = self.log_path.read_text(encoding="utf-8") if self.log_path.is_file() else ""
        after = edit_task(before, self.tid, changes, appends)
        verify_edit(before, after, self.tid, changes, appends)
        new_state = state or old
        step = f"{old} -> {new_state}" if new_state != old else new_state
        line = f"- {datetime.date.today().isoformat()} {self.tid} {step}" + (f": {note}" if note else "")
        sep = "" if not log_before or log_before.endswith("\n") else "\n"
        self.tasks_path.write_text(after, encoding="utf-8")
        self.log_path.write_text(log_before + sep + line + "\n", encoding="utf-8")
        problems = self.validate()
        if problems:
            self.tasks_path.write_text(before, encoding="utf-8")
            self.log_path.write_text(log_before, encoding="utf-8")
            raise Refused("the plan would not validate, change rolled back:\n" + problems)
        if commit:
            rel = f"docs/work/{self.slug}"
            git(self.main, "add", "-A", "--", rel)
            git(self.main, "commit", "-q", "-m", f"workflow: {self.tid} {new_state}", "--", rel)
        return old

    def validate(self) -> str:
        validator = Path(__file__).resolve().parent / "validate_tasks.py"
        if not validator.is_file():
            raise Refused(f"validator not found next to taskgit.py: {validator}")
        proc = subprocess.run([sys.executable, str(validator), f"docs/work/{self.slug}"],
                              cwd=self.main, capture_output=True, text=True)
        return "" if proc.returncode == 0 else (proc.stdout + proc.stderr).strip()


# ---------------------------------------------------------- environment steps
def make(cwd: Path, *args: str) -> None:
    proc = subprocess.run(["make", "-s", *args], cwd=cwd, capture_output=True, text=True)
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout).strip().splitlines()[-3:]
        raise OSError(f"make {' '.join(args)} failed: {' | '.join(tail)}")


def slot_project(cwd: Path) -> str | None:
    env = cwd / ".env.local"
    if env.is_file():
        found = re.search(r"^COMPOSE_PROJECT_NAME=(\S+)$", env.read_text(), re.M)
        return found.group(1) if found else None
    return None


def env_up(cwd: Path, slot: str, fresh: bool) -> str | None:
    """Slot, setup and up (fresh), or up alone. Returns the compose project."""
    if not (cwd / "Makefile").is_file():
        return None
    if fresh:
        make(cwd, "slot", f"NAME={slot}")
        make(cwd, "setup")
    make(cwd, "up")
    return slot_project(cwd)


def env_down(cwd: Path) -> None:
    if (cwd / "Makefile").is_file():
        subprocess.run(["make", "-s", "down"], cwd=cwd, capture_output=True)


def remove_worktree(ctx: Ctx, path: Path) -> None:
    if path.exists():
        env_down(path)
        git(ctx.main, "worktree", "remove", "--force", str(path), check=False)
    git(ctx.main, "worktree", "prune", check=False)


# ----------------------------------------------------------------- commands
START_FILES = ("ENVIRONMENT.md", "Makefile")


def start_check(wt: Path, ctx: Ctx, task: dict) -> None:
    need = [str(Path(ctx.doc()["brief"])), f"docs/work/{ctx.slug}/tasks.yaml"]
    if task.get("type") != "infrastructure":
        need += list(START_FILES)
    missing = [p for p in need if not (wt / p).is_file()]
    if not (wt / ".agentic-kit" / "hooks").is_dir() and (ctx.main / ".agentic-kit" / "hooks").is_dir():
        missing.append(".agentic-kit/hooks/")
    if not ((wt / ".claude/skills").is_dir() or (wt / ".agents/skills").is_dir()):
        missing.append("skills (.claude/skills or .agents/skills)")
    if not ((wt / ".claude/agents").is_dir() or (wt / ".codex/agents").is_dir()):
        missing.append("agents (.claude/agents or .codex/agents)")
    if missing:
        raise Refused("start check failed, missing in the worktree: " + ", ".join(missing)
                      + " (commit them on the feature branch first)")


def cmd_enter(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    ctx.require_clean()
    doc, task = ctx.doc(), ctx.task()
    mode, state = args.mode, task["state"]
    allowed_from = {"start": {"ready"},
                    "rework": {"checking", "reviewing", "awaiting-manual", "investigating"},
                    "continue": {"needs-decision"}}[mode]
    if state not in allowed_from:
        raise Refused(f"mode '{mode}' needs state {'/'.join(sorted(allowed_from))}, task is '{state}'")
    for dep in task.get("depends_on", []):
        if task_of(doc, str(dep))["state"] != "done":
            raise Refused(f"dependency {dep} is not done")
    attempts = task["attempts"]
    if mode != "continue":
        limit = task["max_attempts"] + task["additional_attempts_granted"]
        if attempts + 1 > limit:
            raise Refused(f"attempt {attempts + 1} would exceed the budget of {limit}: "
                          "record needs-decision and ask the user")
    running = [t for t in doc["tasks"] if t["state"] in ACTIVE and str(t["id"]) != ctx.tid]
    if mode == "start" and len(running) >= doc.get("max_parallel", 1):
        raise Refused(f"max_parallel={doc.get('max_parallel')} reached: "
                      + ", ".join(str(t["id"]) for t in running))
    feature_head = git(ctx.main, "rev-parse", ctx.feature)
    note = args.log or ""
    sets: dict[str, object] = {}
    if mode != "continue":
        sets["attempts"] = attempts + 1

    if mode == "start":
        branch = f"task/{ctx.slug}/{ctx.tid}"
        wt = ctx.worktree_path()
        if wt.exists() or git(ctx.main, "branch", "--list", branch):
            raise Refused(f"worktree or branch already exists: {wt} / {branch}")
        ctx.wt_base.mkdir(parents=True, exist_ok=True)
        git(ctx.main, "worktree", "add", str(wt), "-b", branch, ctx.feature)
        try:
            start_check(wt, ctx, task)
            project = None
            if not args.no_env:
                try:
                    project = env_up(wt, ctx.tid, fresh=True)
                except OSError as exc:
                    raise Refused(f"ENV: {exc}")
        except Refused as exc:
            remove_worktree(ctx, wt)
            git(ctx.main, "branch", "-D", branch, check=False)
            result("CANNOT_START", task=ctx.tid, reason=str(exc).replace("\n", " "))
            return EXIT_ENV if str(exc).startswith("ENV:") else EXIT_REFUSED
        sets.update(branch=branch, worktree=str(wt), compose_project=project,
                    base_commit=feature_head, review_base_commit=feature_head)
        try:
            ctx.record("implementing", sets, [], note or f"start, attempt {attempts + 1}, base {feature_head[:9]}")
        except Refused:
            remove_worktree(ctx, wt)
            git(ctx.main, "branch", "-D", branch, check=False)
            raise
        result("STARTED", task=ctx.tid, worktree=wt, branch=branch, base=feature_head[:9], attempt=attempts + 1)
        return 0

    # rework / continue: reuse the worktree, bring in the feature head
    wt = ctx.task_worktree()
    if git(wt, "status", "--porcelain"):
        raise Refused(f"task worktree {wt} has uncommitted changes: save them as a recovery "
                      "patch first (recovery procedure), then retry")
    merge = run(["git", "merge", "--no-edit", ctx.feature], wt, check=False)
    if merge.returncode != 0:
        if run(["git", "rev-parse", "-q", "--verify", "MERGE_HEAD"], wt, False).returncode != 0:
            raise Refused("sync merge failed without a conflict: " + (merge.stderr or merge.stdout).strip())
        ctx.save("pending-sync", {"feature_commit": feature_head})
        ctx.record("implementing", sets, [], (note + " " if note else "") + f"{mode}: sync conflict with {feature_head[:9]}; executor resolves it first")
        result("CONFLICT", task=ctx.tid, worktree=wt, feature_commit=feature_head[:9],
               next="start the executor in rework mode to resolve and commit the merge, then run sync-done")
        return EXIT_CONFLICT
    sets["review_base_commit"] = feature_head
    project = None
    if not args.no_env:
        try:
            project = env_up(wt, ctx.tid, fresh=False)
        except OSError as exc:
            result("CANNOT_RUN", task=ctx.tid, reason=str(exc))
            return EXIT_ENV
    if project:
        sets["compose_project"] = project
    ctx.record("implementing", sets, [], note or f"{mode}, attempt {sets.get('attempts', attempts)}, synced with {feature_head[:9]}")
    result("ENTERED", task=ctx.tid, mode=mode, worktree=wt, synced=feature_head[:9],
           attempt=sets.get("attempts", attempts))
    return 0


def cmd_sync_done(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    pending = ctx.load("pending-sync")
    if not pending:
        raise Refused("no sync is pending for this task")
    wt = ctx.task_worktree()
    if run(["git", "rev-parse", "-q", "--verify", "MERGE_HEAD"], wt, False).returncode == 0:
        raise Refused("the merge is still in progress in the task worktree")
    commit = pending["feature_commit"]
    if run(["git", "merge-base", "--is-ancestor", commit, "HEAD"], wt, False).returncode != 0:
        raise Refused(f"feature commit {commit[:9]} is not in the task branch: the merge was not committed")
    ctx.record(None, {"review_base_commit": commit}, [], f"synced with {commit[:9]} (conflict resolved)")
    ctx.forget("pending-sync")
    result("SYNCED", task=ctx.tid, review_base=commit[:9])
    return 0


def cmd_record(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    sets: dict[str, object] = {}
    for item in args.set:
        key, sep, raw = item.partition("=")
        if not sep:
            raise Refused(f"--set needs KEY=VALUE: {item}")
        sets[key] = None if raw == "null" else int(raw) if key in INTS else raw
    if args.head:
        wt = ctx.task_worktree()
        if git(wt, "status", "--porcelain"):
            raise Refused("task worktree has uncommitted changes: never check or review uncommitted work")
        sets["head_commit"] = git(wt, "rev-parse", "HEAD")
    appends = []
    for item in args.append:
        key, sep, path = item.partition("=")
        if not sep:
            raise Refused(f"--append needs KEY=PATH: {item}")
        if not (ctx.main / path).is_file():
            raise Refused(f"file not found for {key}: {path}")
        appends.append((key, path))
    if not (args.state or sets or appends):
        raise Refused("nothing to record: give --state, --head, --set or --append")
    old = ctx.record(args.state, sets, appends, args.log or "")
    result("RECORDED", task=ctx.tid, state=args.state or old, was=old)
    return 0


def cmd_snapshot(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    ctx.require_clean()
    task = ctx.task()
    if task["state"] != "checking":
        raise Refused(f"a review snapshot starts from 'checking', task is '{task['state']}'")
    head = task.get("head_commit")
    if not head:
        raise Refused("task has no head_commit: record it with --head when the executor returns DONE")
    suffix = f"-r{task['attempts']}"
    wt = ctx.worktree_path(suffix)
    if wt.exists():
        raise Refused(f"snapshot already exists: {wt}")
    ctx.wt_base.mkdir(parents=True, exist_ok=True)
    git(ctx.main, "worktree", "add", "--detach", str(wt), head)
    if not args.no_env and (wt / "Makefile").is_file():
        try:
            make(wt, "slot", f"NAME={ctx.tid}-r{task['attempts']}")
            make(wt, "setup")
            make(wt, "up")
        except OSError as exc:
            remove_worktree(ctx, wt)
            result("CANNOT_RUN", task=ctx.tid, reason=str(exc))
            return EXIT_ENV
    ctx.record("reviewing", {}, [], f"snapshot {wt} at {head[:9]}, range {task['review_base_commit'][:9]}..{head[:9]}")
    result("SNAPSHOT", task=ctx.tid, path=wt, base=task["review_base_commit"], head=head)
    return 0


def cmd_snapshot_drop(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    task = ctx.task()
    wt = ctx.worktree_path(f"-r{task['attempts']}")
    remove_worktree(ctx, wt)
    result("SNAPSHOT_REMOVED", task=ctx.tid, path=wt)
    return 0


def cmd_candidate(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    ctx.require_clean()
    task = ctx.task()
    if task["state"] != "integrating":
        raise Refused(f"a candidate needs state 'integrating', task is '{task['state']}'")
    if ctx.load("candidate"):
        raise Refused("a candidate already exists: promote it or `drop` it first")
    head = task["head_commit"]
    feature_head = git(ctx.main, "rev-parse", ctx.feature)
    wt = ctx.worktree_path("-int")
    if wt.exists():
        raise Refused(f"candidate path exists: {wt}")
    ctx.wt_base.mkdir(parents=True, exist_ok=True)
    git(ctx.main, "worktree", "add", "--detach", str(wt), feature_head)
    merge = run(["git", "merge", "--no-ff", "--no-edit", "-m", f"merge {ctx.tid}", head], wt, check=False)
    if merge.returncode != 0:
        run(["git", "merge", "--abort"], wt, check=False)
        remove_worktree(ctx, wt)
        result("CONFLICT", task=ctx.tid, feature=feature_head[:9], head=head[:9],
               next="drop --failed, then investigate")
        return 0
    cand = git(wt, "rev-parse", "HEAD")
    changed = git(wt, "diff", "--name-only", head, cand).splitlines()
    fast = all(p.startswith(f"docs/work/{ctx.slug}/") for p in changed)
    ctx.save("candidate", {"feature_head": feature_head, "commit": cand, "path": str(wt), "fast": fast})
    if fast:
        result("FAST_PATH", task=ctx.tid, candidate=cand, path=wt,
               note="only workflow state landed since the task synced: promote without the checks")
    else:
        result("NEEDS_CHECKS", task=ctx.tid, candidate=cand, path=wt, slot=f"{ctx.tid}-int",
               note="run slot, setup, up, check, verification, down in the candidate, then promote or drop")
    return 0


def cmd_promote(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    ctx.require_clean()
    task = ctx.task()
    rec = ctx.load("candidate")
    if not rec:
        raise Refused("no candidate: run `candidate` first")
    if task["state"] != "integrating":
        raise Refused(f"promotion needs state 'integrating', task is '{task['state']}'")
    if args.evidence and not (ctx.main / args.evidence).is_file():
        raise Refused(f"evidence file not found: {args.evidence}")  # before anything is merged or removed
    feature_head = git(ctx.main, "rev-parse", ctx.feature)
    if feature_head != rec["feature_head"]:
        remove_worktree(ctx, Path(rec["path"]))
        ctx.forget("candidate")
        result("STALE", task=ctx.tid, was=rec["feature_head"][:9], now=feature_head[:9],
               next="the feature branch moved; run `candidate` again")
        return 0
    ff = run(["git", "merge", "--ff-only", rec["commit"]], ctx.main, check=False)
    if ff.returncode != 0:
        raise Refused("fast-forward failed: " + (ff.stderr or ff.stdout).strip())
    remove_worktree(ctx, Path(rec["path"]))
    ctx.forget("candidate")
    branch, wt = task.get("branch"), task.get("worktree")
    if wt:
        remove_worktree(ctx, Path(wt))
    if branch:
        git(ctx.main, "branch", "-d", branch, check=False)
    appends = []
    if args.evidence:
        appends.append(("evidence", args.evidence))
    ctx.record("done", {}, appends, args.log or f"promoted {rec['commit'][:9]} (fast-forward), branch and worktree removed")
    result("DONE", task=ctx.tid, promoted=rec["commit"])
    return 0


def cmd_drop(args: argparse.Namespace) -> int:
    ctx = Ctx(args.slug, args.id)
    ctx.require_feature_branch()
    task = ctx.task()
    rec = ctx.load("candidate")
    if rec:
        remove_worktree(ctx, Path(rec["path"]))
        ctx.forget("candidate")
    if args.failed:
        ctx.require_clean()
        ctx.record("investigating", {"integration_attempts": task["integration_attempts"] + 1}, [],
                   args.log or "candidate failed or conflicted; feature branch untouched")
    result("DROPPED", task=ctx.tid, failed=bool(args.failed))
    return 0


# --------------------------------------------------------------------- main
def parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description="Mechanical task steps for the agentic workflow.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def add(name: str, fn, ident: bool = True):
        p = sub.add_parser(name)
        p.add_argument("slug")
        if ident:
            p.add_argument("id")
        p.set_defaults(fn=fn)
        return p

    enter = sub.add_parser("enter")
    enter.add_argument("mode", choices=["start", "rework", "continue"])
    enter.add_argument("slug")
    enter.add_argument("id")
    enter.add_argument("--no-env", action="store_true")
    enter.add_argument("--log")
    enter.set_defaults(fn=cmd_enter)

    add("sync-done", cmd_sync_done)
    rec = add("record", cmd_record)
    rec.add_argument("--state")
    rec.add_argument("--head", action="store_true")
    rec.add_argument("--set", action="append", default=[])
    rec.add_argument("--append", action="append", default=[])
    rec.add_argument("--log")
    snap = add("snapshot", cmd_snapshot)
    snap.add_argument("--no-env", action="store_true")
    add("snapshot-drop", cmd_snapshot_drop)
    add("candidate", cmd_candidate)
    prom = add("promote", cmd_promote)
    prom.add_argument("--evidence")
    prom.add_argument("--log")
    drop = add("drop", cmd_drop)
    drop.add_argument("--failed", action="store_true")
    drop.add_argument("--log")
    return ap


def main() -> int:
    args = parser().parse_args()
    try:
        return args.fn(args)
    except Refused as exc:
        result("REFUSED", reason=str(exc).replace("\n", " | "))
        return EXIT_REFUSED


if __name__ == "__main__":
    sys.exit(main())
