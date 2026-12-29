#!/usr/bin/env python3
"""Ticket and pull-request flow for the agentic pod.

One ticket is one file, and its status is the folder it sits in. Each
claimed ticket gets its own worktree and branch, one pull request, and
fresh reviewers. CI runs the whole suite on the pull request; the agent
runs only the tests it wrote or changed. Tickets live OUTSIDE the product
repository, so status changes never create commits or merge conflicts.

Layout (override the root with AGENTIC_FACTORY):
    <repo parent>/<repo>-factory/
        tickets/{todo,doing,review,done}/<ID>.md   front matter + goal
        reports/<ID>-<n>.md                        review reports
        log.md                                     one line per transition
        config.json                                optional: max_parallel, base, stale_hours
    <repo parent>/<repo>-wt/<ID>[-r<n>]            task worktrees, review snapshots

Run from the main checkout of the product repository:

    pod.py validate
    pod.py status
    pod.py claim   <ID> [--no-env]      todo -> doing: worktree, branch, slot
    pod.py submit  <ID>                 doing -> review: push, open/update PR
    pod.py review-start <ID> [--no-env] detached snapshot of the PR head
    pod.py review-end   <ID>            remove the snapshot
    pod.py report  <ID> <file>          save a review report, print its verdict
    pod.py fix     <ID> [--ci-failed] [--no-env]   review -> doing: rework
    pod.py merge   <ID> [--approve-risk]            gated merge, then finish
    pod.py finish  <ID>                 clean up after a merged PR
    pod.py gc [--apply]                 reconcile tickets, worktrees, PRs

Every command ends with one line, `RESULT: <KEY> ...`. Exit codes:
    0 done   1 refused (nothing changed)   2 usage   3 sync conflict   4 environment failed

With a project policy in the main checkout (.agentic-kit/policy.json, factory
profile) the same commands run the bounded PR flow of factory.py, which adds:

    pod.py approve-spec <path>          record the user's approval of a spec
    pod.py plan-reserve <project> ...   reserve a planning dispatch
    pod.py plan-record  <project> ...   record its outcome
    pod.py accept  <ID>                 validate a proposal -> todo (create only)
    pod.py sync    <ID>                 update a PR that fell behind its base
    pod.py stop    <ID> ...             record a worker's BLOCKED or QUESTION
    pod.py decide  <ID> <action> --note record the user's decision
    pod.py migrate <ID>                 controller state for an older ticket
    pod.py outbox [--receipt KEY URL]   pending Issue and comment intents
    pod.py outbox --publish KEY         post one review comment (policy opt-in)

Pushes only ever go to `task/*` branches. Merging is gated here, not by
GitHub approvals (one identity cannot approve its own pull request).
Requires Git, Python 3.10+, PyYAML and, for submit/merge, the `gh` CLI.
"""
from __future__ import annotations

import argparse
import datetime as dt
import fcntl
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import factory  # noqa: E402
import policy  # noqa: E402
from taskgit import (EXIT_CONFLICT, EXIT_ENV, EXIT_REFUSED, Refused, env_down,  # noqa: E402
                     env_up, git, make, result, run, slot_project, yaml)

STATUSES = ("todo", "doing", "review", "done")
TYPES = {"feature", "bugfix", "refactor", "infrastructure", "spike", "docs"}
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]*$")
RESERVED_ID_RE = re.compile(r"-(r\d+|int)$")
DEFAULTS = {"max_parallel": 2, "base": "main", "stale_hours": 2, "max_attempts": 3, "required_checks": []}
LISTS = ("depends_on", "touches", "covers", "skills", "languages", "verification", "read_first", "reviews")
FIELD_ORDER = ("id", "title", "type", "epic", "goal", "depends_on", "stack_base", "touches", "covers",
               "skills", "languages", "verification", "security_trigger", "read_first",
               "branch", "worktree", "compose_project", "pr", "base_commit", "review_base",
               "head_commit", "attempts", "claimed_at", "last_seen", "reviews")
LOCK_WAIT = 300  # seconds a command waits for the factory lock
GREEN = {"SUCCESS", "NEUTRAL", "SKIPPED"}


def parse_time(value: object) -> dt.datetime:
    """A timestamp as written by now(), or as YAML parsed it when hand-edited."""
    if isinstance(value, dt.datetime):
        return value if value.tzinfo else value.replace(tzinfo=dt.timezone.utc)
    return dt.datetime.strptime(str(value), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc)


def now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ------------------------------------------------------------------ tickets
class Ticket:
    def __init__(self, path: Path, meta: dict, body: str) -> None:
        self.path, self.meta, self.body = path, meta, body

    @property
    def id(self) -> str:
        return str(self.meta["id"])

    @property
    def status(self) -> str:
        return self.path.parent.name

    def __getitem__(self, key: str):
        return self.meta.get(key)

    @staticmethod
    def load(path: Path) -> "Ticket":
        text = path.read_text(encoding="utf-8")
        m = re.match(r"\A---\n(.*?)\n---\n?(.*)\Z", text, re.S)
        if not m:
            raise Refused(f"{path.name}: no front matter (--- ... ---)")
        try:
            meta = yaml.safe_load(m.group(1))
        except yaml.YAMLError as exc:
            raise Refused(f"{path.name}: invalid YAML: {exc}")
        if not isinstance(meta, dict):
            raise Refused(f"{path.name}: front matter must be a mapping")
        return Ticket(path, meta, m.group(2))

    def save(self) -> None:
        ordered = {k: self.meta[k] for k in FIELD_ORDER if k in self.meta}
        ordered.update({k: v for k, v in self.meta.items() if k not in ordered})
        head = yaml.safe_dump(ordered, sort_keys=False, allow_unicode=True).rstrip("\n")
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(f"---\n{head}\n---\n{self.body}", encoding="utf-8")
        os.replace(tmp, self.path)


class Pod:
    def __init__(self, base: str | None = None) -> None:
        top = run(["git", "rev-parse", "--show-toplevel"], Path.cwd()).stdout.strip()
        self.main = Path(top)
        if Path.cwd().resolve() != self.main.resolve():
            raise Refused("run from the root of the main checkout")
        common = Path(git(self.main, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        if common.parent.resolve() != self.main.resolve():
            raise Refused("run from the main checkout, not from a linked worktree")
        root = os.environ.get("AGENTIC_FACTORY")
        self.factory = Path(root) if root else self.main.parent / f"{self.main.name}-factory"
        self.wt_base = self.main.parent / f"{self.main.name}-wt"
        cfg = dict(DEFAULTS)
        cfg_path = self.factory / "config.json"
        if cfg_path.is_file():
            cfg.update(json.loads(cfg_path.read_text()))
        self.policy = None
        # The mode comes from the main checkout only, never from a worktree or an agent.
        if (self.main / ".agentic-kit" / "policy.json").is_file() or policy.profile(self.main) == "factory":
            try:
                self.policy = policy.load(self.main)
                policy.check_config(self.policy, json.loads(cfg_path.read_text()) if cfg_path.is_file() else {})
            except policy.PolicyError as exc:
                raise Refused(f"configuration: {exc}")
        if base:
            cfg["base"] = base
        self.cfg = cfg
        for status in STATUSES:
            (self.factory / "tickets" / status).mkdir(parents=True, exist_ok=True)
        (self.factory / "reports").mkdir(exist_ok=True)
        if self.policy:  # the guard reads these folders as "factory mode"
            (self.factory / "controller").mkdir(exist_ok=True)
            (self.factory / "proposals").mkdir(exist_ok=True)

    # -- lookup
    def folder(self, status: str) -> Path:
        return self.factory / "tickets" / status

    def all(self) -> list[Ticket]:
        out = []
        for status in STATUSES:
            for path in sorted(self.folder(status).glob("*.md")):
                out.append(Ticket.load(path))
        return out

    def find(self, tid: str) -> Ticket:
        for status in STATUSES:
            path = self.folder(status) / f"{tid}.md"
            if path.is_file():
                return Ticket.load(path)
        raise Refused(f"ticket {tid} not found")

    def move(self, t: Ticket, status: str) -> None:
        dest = self.folder(status) / t.path.name
        try:
            os.rename(t.path, dest)  # atomic on one filesystem: this is the lock
        except FileNotFoundError:
            raise Refused(f"ticket {t.id} is no longer in {t.status}/ (claimed by someone else?)")
        t.path = dest

    def log(self, tid: str, text: str) -> None:
        with open(self.factory / "log.md", "a", encoding="utf-8") as fh:
            fh.write(f"- {now()} {tid} {text}\n")

    # -- git
    @property
    def has_origin(self) -> bool:
        return bool(git(self.main, "remote").split()) and "origin" in git(self.main, "remote").split()

    def fetch(self) -> None:
        if self.has_origin:
            run(["git", "fetch", "-q", "origin"], self.main)

    def base_ref(self, branch: str | None = None) -> str:
        name = branch or self.cfg["base"]
        remote = f"origin/{name}"
        if self.has_origin and run(["git", "rev-parse", "--verify", "-q", remote], self.main, False).returncode == 0:
            return remote
        return name

    def pr_base(self, t: Ticket) -> str:
        sb = t["stack_base"]
        if sb:
            parent = self.find(str(sb))
            if parent.status != "done":
                return f"task/{sb}"
        return self.cfg["base"]

    def worktree(self, t: Ticket, suffix: str = "") -> Path:
        return self.wt_base / f"{t.id}{suffix}"

    def gh(self, *args: str) -> str:
        if shutil.which("gh") is None:
            raise Refused("the gh CLI is required for this command")
        return run(["gh", *args], self.main).stdout.strip()


def overlaps(a: str, b: str) -> bool:
    a, b = a.rstrip("/"), b.rstrip("/")
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def load_guard():
    """The guard module that sits next to tools/. The merge gate and the guard
    must read protected paths the same way, so there is one matcher: the guard's."""
    path = Path(__file__).resolve().parent.parent / "hooks" / "guard.py"
    if not path.is_file():
        raise Refused(f"{path} not found: cannot match protected paths, so cannot merge")
    spec = importlib.util.spec_from_file_location("agentic_kit_guard", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def protected_hits(pod: Pod, paths: list[str]) -> list[str]:
    """Changed paths a PR may not merge without the user: CI, kit and environment
    files, plus the project's protected-paths list."""
    guard = load_guard()
    patterns = [".github/**", *guard.KIT_FILES, *guard.ENVIRONMENT_FILES, *guard.protected_patterns(pod.main)]
    return sorted(p for p in paths if guard.match(p, patterns))


# --------------------------------------------------------------- validation
def validate_tickets(pod: Pod) -> list[str]:
    errs: list[str] = []
    tickets: dict[str, Ticket] = {}
    for status in STATUSES:
        for path in sorted(pod.folder(status).glob("*.md")):
            try:
                t = Ticket.load(path)
            except Refused as exc:
                errs.append(str(exc))
                continue
            tid = str(t["id"])
            if tid in tickets:
                errs.append(f"{tid}: appears in {tickets[tid].status}/ and {status}/")
                continue
            tickets[tid] = t
            if path.stem != tid:
                errs.append(f"{path.name}: id '{tid}' does not match the file name")
    for tid, t in tickets.items():
        where = f"{tid}"
        if not ID_RE.match(tid):
            errs.append(f"{where}: id must match {ID_RE.pattern}")
        elif RESERVED_ID_RE.search(tid):
            errs.append(f"{where}: id '{tid}' is reserved (a trailing -r<n> or -int names review snapshots)")
        for key in ("title", "goal"):
            if not isinstance(t[key], str) or not t[key].strip():
                errs.append(f"{where}: '{key}' must be a non-empty string")
        if t["type"] not in TYPES:
            errs.append(f"{where}: unknown type '{t['type']}'")
        for key in LISTS:
            v = t[key]
            if v is not None and not (isinstance(v, list) and all(isinstance(x, str) for x in v)):
                errs.append(f"{where}: '{key}' must be a list of strings")
        if t["security_trigger"] is not None and not isinstance(t["security_trigger"], bool):
            errs.append(f"{where}: 'security_trigger' must be true or false")
        deps = t["depends_on"] if isinstance(t["depends_on"], list) else []
        for d in deps:
            if d not in tickets:
                errs.append(f"{where}: depends on unknown ticket '{d}'")
        sb = t["stack_base"]
        if sb and sb not in deps:
            errs.append(f"{where}: stack_base '{sb}' must also be in depends_on")
        if t.status in ("doing", "review"):
            for key in ("branch", "worktree"):
                if not t[key]:
                    errs.append(f"{where}: a {t.status} ticket needs '{key}'")
        if t.status == "review" and not (t["pr"] and t["head_commit"]):
            errs.append(f"{where}: a review ticket needs 'pr' and 'head_commit'")
        if t.status in ("doing", "review", "done"):
            for d in deps:
                dep = tickets.get(d)
                if dep and dep.status != "done" and not (sb == d and dep.status in ("review", "doing")):
                    errs.append(f"{where}: is {t.status} but dependency {d} is {dep.status}")
    # dependency cycles
    state: dict[str, int] = {}

    def visit(n: str, path: list[str]) -> None:
        if state.get(n) == 2 or n not in tickets:
            return
        if state.get(n) == 1:
            errs.append("dependency cycle: " + " -> ".join(path[path.index(n):] + [n]))
            return
        state[n] = 1
        for d in tickets[n]["depends_on"] or []:
            visit(d, path + [n])
        state[n] = 2

    for n in tickets:
        visit(n, [])
    if pod.policy:
        errs += factory.validate(pod, tickets)
    # open work must not overlap (a stacked child may overlap its parent)
    open_ = [t for t in tickets.values() if t.status in ("doing", "review")]
    for i, a in enumerate(open_):
        for b in open_[i + 1:]:
            if a["stack_base"] == b.id or b["stack_base"] == a.id:
                continue
            for pa in a["touches"] or []:
                for pb in b["touches"] or []:
                    if overlaps(pa, pb):
                        errs.append(f"{a.id} and {b.id} both touch '{pa}'")
    return errs


# ----------------------------------------------------------------- commands
def cmd_validate(args, pod: Pod) -> int:
    errs = validate_tickets(pod)
    if errs:
        print(f"INVALID: {len(errs)} problem(s) in {pod.folder('todo').parent}")
        for e in errs:
            print(f"  - {e}")
        result("INVALID", problems=len(errs))
        return EXIT_REFUSED
    result("VALID", tickets=len(pod.all()))
    return 0


def cmd_status(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_status(args, pod)
    for t in pod.all():
        pr = f" PR#{t['pr']}" if t["pr"] else ""
        print(f"{t.status:7} {t.id:12} {t['title']}{pr}")
    result("STATUS", tickets=len(pod.all()))
    return 0


def start_point(pod: Pod, t: Ticket) -> tuple[str, str]:
    """(git start ref, PR base branch) for a ticket."""
    pr_base = pod.pr_base(t)
    if pr_base.startswith("task/"):
        ref = pr_base
        if pod.has_origin and run(["git", "rev-parse", "--verify", "-q", f"origin/{pr_base}"], pod.main, False).returncode == 0:
            ref = f"origin/{pr_base}"
        return ref, pr_base
    return pod.base_ref(pr_base), pr_base


def cmd_claim(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_claim(args, pod)
    t = pod.find(args.id)
    if t.status != "todo":
        raise Refused(f"ticket {t.id} is in {t.status}/, only a todo ticket can be claimed")
    errs = validate_tickets(pod)
    if errs:
        raise Refused("tickets do not validate: " + "; ".join(errs[:3]))
    sb = t["stack_base"]
    for d in t["depends_on"] or []:
        dep = pod.find(str(d))
        stacked_ok = d == sb and dep.status in ("review", "done")
        if dep.status != "done" and not stacked_ok:
            raise Refused(f"dependency {d} is {dep.status}")
    doing = [x for x in pod.all() if x.status == "doing"]
    if len(doing) >= int(pod.cfg["max_parallel"]):
        raise Refused(f"max_parallel={pod.cfg['max_parallel']} reached: " + ", ".join(x.id for x in doing))
    for other in pod.all():
        if other.status in ("doing", "review") and other.id != sb:
            for pa in t["touches"] or []:
                for pb in other["touches"] or []:
                    if overlaps(pa, pb):
                        raise Refused(f"touches '{pa}' overlap with {other.status} ticket {other.id} ('{pb}')")
    branch = f"task/{t.id}"
    wt = pod.worktree(t)
    if wt.exists() or run(["git", "rev-parse", "--verify", "-q", f"refs/heads/{branch}"], pod.main, False).returncode == 0:
        raise Refused(f"worktree or branch already exists: {wt} / {branch}")
    pod.fetch()
    ref, pr_base = start_point(pod, t)
    pod.move(t, "doing")  # the claim
    try:
        pod.wt_base.mkdir(parents=True, exist_ok=True)
        git(pod.main, "worktree", "add", str(wt), "-b", branch, ref)
        project = None
        if not args.no_env:
            try:
                project = env_up(wt, t.id, fresh=True)
            except OSError as exc:
                raise Refused(f"ENV: {exc}")
    except Refused as exc:
        if wt.exists():
            env_down(wt)
            git(pod.main, "worktree", "remove", "--force", str(wt), check=False)
        git(pod.main, "branch", "-D", branch, check=False)
        pod.move(t, "todo")
        result("CANNOT_CLAIM", ticket=t.id, reason=str(exc).replace("\n", " "))
        return EXIT_ENV if str(exc).startswith("ENV:") else EXIT_REFUSED
    start = git(wt, "rev-parse", "HEAD")
    t.meta.update(branch=branch, worktree=str(wt), compose_project=project, base_commit=start,
                  attempts=int(t["attempts"] or 0) + 1, claimed_at=now(), last_seen=now())
    t.save()
    pod.log(t.id, f"todo -> doing, attempt {t['attempts']}, branch {branch} from {ref} ({start[:9]})")
    result("CLAIMED", ticket=t.id, worktree=wt, branch=branch, pr_base=pr_base, start=start[:9])
    return 0


def pr_number(url: str) -> int:
    m = re.search(r"/pull/(\d+)", url)
    if not m:
        raise Refused(f"cannot read a PR number from: {url}")
    return int(m.group(1))


def cmd_submit(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_submit(args, pod)
    t = pod.find(args.id)
    if t.status != "doing":
        raise Refused(f"ticket {t.id} is in {t.status}/, submit needs doing/")
    if not pod.has_origin:
        raise Refused("no 'origin' remote: add one before submitting")
    wt = Path(t["worktree"])
    if not wt.is_dir():
        raise Refused(f"worktree missing: {wt}")
    branch = t["branch"]
    if not str(branch).startswith("task/"):
        raise Refused(f"refusing to push '{branch}': only task/* branches are pushed")
    if git(wt, "status", "--porcelain"):
        raise Refused("worktree has uncommitted changes: commit the work first")
    head = git(wt, "rev-parse", "HEAD")
    if head == t["base_commit"] and not t["pr"]:
        raise Refused("no commits since the claim: nothing to submit")
    run(["git", "push", "-q", "-u", "origin", f"{branch}:{branch}"], wt)
    pr_base = pod.pr_base(t)
    if not t["pr"]:
        body = (f"Ticket: {t.id}\n\n{t['goal']}\n\nCovers: {', '.join(t['covers'] or []) or 'n/a'}\n"
                "Review against the ticket's criteria, not against this text.\n")
        with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as fh:
            fh.write(body)
        try:
            url = pod.gh("pr", "create", "--base", pr_base, "--head", branch,
                         "--title", f"{t.id}: {t['title']}", "--body-file", fh.name)
        finally:
            os.unlink(fh.name)
        t.meta["pr"] = pr_number(url.splitlines()[-1])
    changed = git(wt, "diff", "--name-only", f"{t['base_commit']}..{head}").splitlines()
    declared = t["touches"] or []
    undeclared = sorted(p for p in changed if not any(overlaps(p, d) for d in declared))
    env_down(wt)  # a ticket waiting on CI or review holds no containers
    # a new head needs a new snapshot: an old review_base would let a stale report through
    t.meta.update(head_commit=head, review_base=None, last_seen=now())
    pod.move(t, "review")
    t.save()
    pod.log(t.id, f"doing -> review, PR #{t['pr']} -> {pr_base}, head {head[:9]}"
                  + (f"; changed files outside touches: {', '.join(undeclared)}" if undeclared else ""))
    result("SUBMITTED", ticket=t.id, pr=t["pr"], head=head[:9], base=pr_base,
           undeclared=",".join(undeclared) or "none")
    return 0


def cmd_review_start(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_review_start(args, pod)
    t = pod.find(args.id)
    if t.status != "review":
        raise Refused(f"ticket {t.id} is in {t.status}/, review needs review/")
    pod.fetch()
    sha = git(pod.main, "rev-parse", f"origin/{t['branch']}")
    if sha != t["head_commit"]:
        raise Refused(f"remote head {sha[:9]} differs from the submitted head {str(t['head_commit'])[:9]}: submit again")
    pr_base = pod.pr_base(t)
    base_ref = pod.base_ref(pr_base) if not pr_base.startswith("task/") else f"origin/{pr_base}"
    review_base = git(pod.main, "merge-base", base_ref, sha)
    wt = pod.worktree(t, f"-r{t['attempts']}")
    if wt.exists():
        raise Refused(f"snapshot already exists: {wt}")
    pod.wt_base.mkdir(parents=True, exist_ok=True)
    git(pod.main, "worktree", "add", "--detach", str(wt), sha)
    if not args.no_env and (wt / "Makefile").is_file():
        try:
            make(wt, "slot", f"NAME={t.id}-r{t['attempts']}")
            make(wt, "setup")
            make(wt, "up")
        except OSError as exc:
            env_down(wt)
            git(pod.main, "worktree", "remove", "--force", str(wt), check=False)
            result("CANNOT_RUN", ticket=t.id, reason=str(exc))
            return EXIT_ENV
    t.meta.update(review_base=review_base, last_seen=now())
    t.save()
    pod.log(t.id, f"review snapshot {wt} range {review_base[:9]}..{sha[:9]}")
    result("SNAPSHOT", ticket=t.id, path=wt, base=review_base, head=sha, pr=t["pr"])
    return 0


def cmd_review_end(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_review_end(args, pod)
    t = pod.find(args.id)
    wt = pod.worktree(t, f"-r{t['attempts']}")
    if wt.exists():
        env_down(wt)
        git(pod.main, "worktree", "remove", "--force", str(wt), check=False)
    git(pod.main, "worktree", "prune", check=False)
    result("SNAPSHOT_REMOVED", ticket=t.id, path=wt)
    return 0


def read_verdict(path: Path, t: Ticket) -> str:
    lines = path.read_text(encoding="utf-8").splitlines()
    heads = [i for i, ln in enumerate(lines) if ln.lstrip().startswith("# Review:")]
    if len(heads) != 1 or sum(ln.lstrip().startswith("Verdict:") for ln in lines) != 1:
        raise Refused("report needs exactly one '# Review:' heading and one 'Verdict:' line")
    lines = lines[heads[0]:]
    expected = f"{t['review_base']}..{t['head_commit']}"
    if len(lines) < 3 or not lines[0].startswith(f"# Review: {t.id},"):
        raise Refused(f"report heading must start '# Review: {t.id},'")
    if not lines[1].rstrip().endswith(f"Range: {expected}"):
        raise Refused(f"report range must be exactly {expected}")
    m = re.fullmatch(r"Verdict: (PASS|CHANGES_REQUIRED|BLOCKED)", lines[2].strip())
    if not m:
        raise Refused("line 3 must be 'Verdict: PASS|CHANGES_REQUIRED|BLOCKED'")
    return m.group(1)


def cmd_report(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_report(args, pod)
    t = pod.find(args.id)
    if t.status != "review":
        raise Refused(f"ticket {t.id} is in {t.status}/, a report needs review/")
    if not t["review_base"]:
        raise Refused("no review_base: run review-start first")
    src = Path(args.file)
    verdict = read_verdict(src, t)
    n = len(t["reviews"] or []) + 1
    dest = pod.factory / "reports" / f"{t.id}-{n}.md"
    text = src.read_text(encoding="utf-8").splitlines()
    start = next(i for i, ln in enumerate(text) if ln.lstrip().startswith("# Review:"))
    dest.write_text("\n".join(text[start:]) + "\n", encoding="utf-8")
    t.meta["reviews"] = list(t["reviews"] or []) + [str(dest)]
    t.meta["last_seen"] = now()
    t.save()
    pod.log(t.id, f"review {n}: {verdict} ({dest.name})")
    result("REPORT", ticket=t.id, verdict=verdict, saved=dest)
    return 0


def last_verdict(t: Ticket) -> str | None:
    """Verdict of the latest report, only if it reviewed the current head."""
    if not t["reviews"]:
        return None
    lines = Path(t["reviews"][-1]).read_text().splitlines()
    if not any(ln.rstrip().endswith(f"..{t['head_commit']}") for ln in lines[:3]):
        return None
    for ln in lines:
        if ln.startswith("Verdict:"):
            return ln.split(":", 1)[1].strip()
    return None


def cmd_fix(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_fix(args, pod)
    t = pod.find(args.id)
    if t.status != "review":
        raise Refused(f"ticket {t.id} is in {t.status}/, fix needs review/")
    if not args.ci_failed and last_verdict(t) != "CHANGES_REQUIRED":
        raise Refused("nothing to fix: the latest review is not CHANGES_REQUIRED (use --ci-failed for a red CI)")
    attempts = int(t["attempts"] or 0)
    limit = int(pod.cfg["max_attempts"])
    if attempts + 1 > limit:
        raise Refused(f"attempt {attempts + 1} would exceed the budget of {limit}: ask the user")
    wt = Path(t["worktree"])
    if not wt.is_dir():
        raise Refused(f"worktree missing: {wt}")
    if git(wt, "status", "--porcelain"):
        raise Refused(f"worktree {wt} has uncommitted changes: save them first")
    pod.fetch()
    pr_base = pod.pr_base(t)
    ref = pod.base_ref(pr_base) if not pr_base.startswith("task/") else f"origin/{pr_base}"
    merge = run(["git", "merge", "--no-edit", ref], wt, check=False)
    if merge.returncode != 0 and run(["git", "rev-parse", "-q", "--verify", "MERGE_HEAD"], wt, False).returncode != 0:
        # not a conflict: nothing changed, so the ticket stays in review/ and no attempt is counted
        raise Refused("sync merge failed without a conflict: " + (merge.stderr or merge.stdout).strip())
    pod.move(t, "doing")
    t.meta.update(attempts=attempts + 1, last_seen=now())
    t.save()
    if merge.returncode != 0:
        pod.log(t.id, f"review -> doing, attempt {attempts + 1}: sync conflict with {ref}")
        result("CONFLICT", ticket=t.id, worktree=wt,
               next="start the executor in rework mode to resolve and commit the merge")
        return EXIT_CONFLICT
    if not args.no_env:
        try:
            project = env_up(wt, t.id, fresh=False)
        except OSError as exc:
            result("CANNOT_RUN", ticket=t.id, reason=str(exc))
            return EXIT_ENV
        if project:
            t.meta["compose_project"] = project
            t.save()
    pod.log(t.id, f"review -> doing, attempt {attempts + 1}, synced with {ref}")
    result("FIXING", ticket=t.id, worktree=wt, attempt=attempts + 1)
    return 0


def ci_state(payload: dict, required: list[str] | None = None) -> tuple[str, str]:
    """('green'|'pending'|'red'|'none', detail) from gh's statusCheckRollup.

    Green needs at least one check that really succeeded (all-skipped is not
    green) and, when config.json lists `required_checks`, every one of them
    reported: a workflow that has not registered yet must not count as passed."""
    rollup = payload.get("statusCheckRollup") or []
    if not rollup:
        return "none", "no CI checks reported"
    bad, pending, names, succeeded = [], [], set(), False
    for e in rollup:
        name = e.get("name") or e.get("context") or "check"
        names.add(name)
        if "conclusion" in e or "status" in e:
            if e.get("status") != "COMPLETED":
                pending.append(name)
            elif e.get("conclusion") not in GREEN:
                bad.append(name)
            elif e.get("conclusion") == "SUCCESS":
                succeeded = True
        elif e.get("state") not in ("SUCCESS",):
            (pending if e.get("state") in ("PENDING", "EXPECTED") else bad).append(name)
        else:
            succeeded = True
    if bad:
        return "red", ", ".join(bad)
    if pending:
        return "pending", ", ".join(pending)
    missing = [r for r in required or [] if r not in names]
    if missing:
        return "pending", "required check(s) not reported yet: " + ", ".join(missing)
    if not succeeded:
        return "none", "no check succeeded (all skipped or neutral)"
    return "green", f"{len(rollup)} checks passed"


def cmd_merge(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_merge(args, pod)
    t = pod.find(args.id)
    if t.status != "review":
        raise Refused(f"ticket {t.id} is in {t.status}/, merge needs review/")
    if not t["pr"]:
        raise Refused("ticket has no PR")
    if t["stack_base"] and pod.find(str(t["stack_base"])).status != "done":
        raise Refused(f"stacked on {t['stack_base']}, which is not merged: merge the bottom of the stack first")
    pod.fetch()
    sha = git(pod.main, "rev-parse", f"origin/{t['branch']}")
    if sha != t["head_commit"]:
        raise Refused(f"remote head {sha[:9]} is not the reviewed head {str(t['head_commit'])[:9]}: review again")
    if last_verdict(t) != "PASS":
        raise Refused("the latest review is not a PASS")
    read_verdict(Path(t["reviews"][-1]), t)  # the report must name exactly this range
    payload = json.loads(pod.gh("pr", "view", str(t["pr"]), "--json", "headRefOid,baseRefName,state,statusCheckRollup"))
    if payload.get("state") != "OPEN":
        raise Refused(f"PR #{t['pr']} is {payload.get('state')}")
    if payload.get("headRefOid") != sha:
        raise Refused("GitHub's PR head differs from the branch head: wait for it to update")
    pr_base = pod.pr_base(t)
    if payload.get("baseRefName") != pr_base:
        raise Refused(f"PR #{t['pr']} targets '{payload.get('baseRefName')}', expected '{pr_base}': "
                      "fix the base on GitHub, then review again")
    state, detail = ci_state(payload, pod.cfg.get("required_checks") or [])
    if state != "green":
        raise Refused(f"CI is not green ({state}: {detail})")
    base_ref = pod.base_ref(pr_base)
    # --no-renames: a moved protected file must show up under its old path too
    changed = git(pod.main, "diff", "--name-only", "--no-renames", f"{base_ref}...{sha}").splitlines()
    hits = protected_hits(pod, changed)
    if hits:
        raise Refused("the PR changes protected paths, only you may merge it: " + ", ".join(hits[:5]))
    if t["security_trigger"] and not args.approve_risk:
        raise Refused("security trigger: ask the user, then pass --approve-risk")
    blocked = finish_blockers(pod, t)
    if blocked:
        raise Refused(blocked)  # before the merge: nothing has happened yet
    # A parent with stacked children is merged with a merge commit: a squash would
    # break ancestry and make every child conflict when it syncs with the base.
    stacked = [x.id for x in pod.all() if x["stack_base"] == t.id and x.status in ("review", "doing")]
    # --match-head-commit: GitHub refuses if the head moved since the review
    pod.gh("pr", "merge", str(t["pr"]), "--merge" if stacked else "--squash", "--match-head-commit", sha)
    after = json.loads(pod.gh("pr", "view", str(t["pr"]), "--json", "state")).get("state")
    if after != "MERGED":  # a merge queue or auto-merge only accepted it
        pod.log(t.id, f"merge of PR #{t['pr']} accepted but not done yet (state {after})")
        result("QUEUED", ticket=t.id, pr=t["pr"], state=after,
               next=f"run `pod.py finish {t.id}` once GitHub reports MERGED; the branch is kept until then")
        return 0
    pod.log(t.id, f"merged PR #{t['pr']} (head {sha[:9]}, CI: {detail}"
                  + (", user approved risk" if t["security_trigger"] else "") + ")")
    return finish(pod, t)


def retarget_dependants(pod: Pod, t: Ticket) -> list[str]:
    """Move PRs stacked on a merged ticket to the base branch, before its branch
    is deleted (GitHub closes a PR whose base branch is deleted). Each child
    gets the new base merged in, goes back to doing/ and must be submitted,
    checked and reviewed again: its head commit changed."""
    notes = []
    base = pod.cfg["base"]
    for d in pod.all():
        if d["stack_base"] != t.id or d.status not in ("review", "doing"):
            continue
        if d["pr"]:
            pod.gh("pr", "edit", str(d["pr"]), "--base", base)
        wt = Path(d["worktree"]) if d["worktree"] else None
        conflict = False
        if wt and wt.is_dir():
            if git(wt, "status", "--porcelain"):
                notes.append(f"{d.id}:dirty")
            else:
                merge = run(["git", "merge", "--no-edit", pod.base_ref(base)], wt, check=False)
                conflict = merge.returncode != 0
        d.meta["stack_base"] = None
        d.meta["last_seen"] = now()
        if d.status == "review":
            pod.move(d, "doing")
        d.save()
        pod.log(d.id, f"retargeted to {base} after {t.id} merged"
                      + ("; sync conflict, executor must resolve" if conflict else "; submit again"))
        notes.append(f"{d.id}:conflict" if conflict else d.id)
    return notes


def finish_blockers(pod: Pod, t: Ticket) -> str:
    """Why finishing would lose work (here or in a stacked child), or ''."""
    wt = Path(t["worktree"]) if t["worktree"] else None
    if wt and wt.is_dir():
        if git(wt, "status", "--porcelain"):
            return f"worktree {wt} has uncommitted work: save or discard it first"
        local = git(wt, "rev-parse", "HEAD")
        if t["head_commit"] and local != t["head_commit"] and run(
                ["git", "merge-base", "--is-ancestor", local, str(t["head_commit"])], wt, False).returncode != 0:
            return f"worktree {wt} has commits that were not pushed (HEAD {local[:9]}): push or drop them first"
    for d in pod.all():
        if d["stack_base"] == t.id and d.status in ("review", "doing") and d["worktree"]:
            dwt = Path(d["worktree"])
            if dwt.is_dir() and git(dwt, "status", "--porcelain"):
                return f"stacked ticket {d.id} has uncommitted work in {dwt}: save it first"
    return ""


def finish(pod: Pod, t: Ticket) -> int:
    blocked = finish_blockers(pod, t)
    if blocked:
        raise Refused(blocked)
    pod.fetch()
    retargeted = retarget_dependants(pod, t)
    branch, wt = t["branch"], t["worktree"]
    if wt and Path(wt).exists():
        env_down(Path(wt))
        git(pod.main, "worktree", "remove", "--force", str(wt), check=False)
    snap = pod.worktree(t, f"-r{t['attempts']}")
    if snap.exists():
        git(pod.main, "worktree", "remove", "--force", str(snap), check=False)
    git(pod.main, "worktree", "prune", check=False)
    if branch and str(branch).startswith("task/"):
        git(pod.main, "branch", "-D", str(branch), check=False)
        if pod.has_origin:
            run(["git", "push", "-q", "origin", "--delete", str(branch)], pod.main, check=False)
    base = pod.cfg["base"]
    if pod.has_origin and git(pod.main, "branch", "--show-current") == base and not git(pod.main, "status", "--porcelain"):
        run(["git", "merge", "--ff-only", "-q", f"origin/{base}"], pod.main, check=False)
    pod.move(t, "done")
    t.meta.update(worktree=None, last_seen=now())
    t.save()
    pod.log(t.id, "-> done, worktree and branch removed")
    result("DONE", ticket=t.id, retargeted=",".join(retargeted) or "none",
           next="submit each retargeted ticket again (new head: CI and review repeat)" if retargeted else "")
    return 0


def cmd_finish(args, pod: Pod) -> int:
    if pod.policy:
        return factory.cmd_finish(args, pod)
    t = pod.find(args.id)
    if t.status != "review" or not t["pr"]:
        raise Refused("finish needs a review/ ticket with a PR")
    payload = json.loads(pod.gh("pr", "view", str(t["pr"]), "--json", "state"))
    if payload.get("state") != "MERGED":
        raise Refused(f"PR #{t['pr']} is {payload.get('state')}, not MERGED")
    return finish(pod, t)


def cmd_gc(args, pod: Pod) -> int:
    found, applied = 0, 0

    def report(kind: str, tid: str, detail: str) -> None:
        nonlocal found
        found += 1
        print(f"GC: {kind} {tid} {detail}")

    tickets = {t.id: t for t in pod.all()}
    cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=float(pod.cfg["stale_hours"]))
    for t in tickets.values():
        if t.status in ("doing", "review") and t["worktree"] and not Path(t["worktree"]).is_dir():
            report("missing-worktree", t.id, f"{t.status}/ ticket, worktree {t['worktree']} is gone")
        if t.status == "doing" and t["last_seen"]:
            seen = parse_time(t["last_seen"])
            if seen < cutoff:
                report("stale-lease", t.id, f"doing/ since {t['last_seen']}, no activity for over {pod.cfg['stale_hours']}h")
    if pod.wt_base.is_dir():
        for path in sorted(pod.wt_base.iterdir()):
            if not path.is_dir():
                continue
            m = re.fullmatch(r"(.+?)(-r\d+|-int)?", path.name)
            tid = m.group(1) if m else path.name
            t = tickets.get(tid)
            if t is None:
                report("orphan-worktree", path.name, f"{path}: no ticket")
            elif t.status == "done" or (m and m.group(2) and t.status != "review"):
                dirty = bool(run(["git", "status", "--porcelain"], path, False).stdout.strip())
                if dirty:
                    report("dirty-worktree", t.id, f"{path}: uncommitted changes, not removed (save a patch)")
                elif args.apply:
                    if not pod.policy:  # factory mode never runs a checkout's Makefile
                        env_down(path)
                    git(pod.main, "worktree", "remove", "--force", str(path), check=False)
                    applied += 1
                    print(f"GC: removed {path}")
                else:
                    report("removable-worktree", t.id, f"{path}: clean and no longer needed (--apply removes it)")
            elif t.status == "todo":
                report("worktree-for-todo", t.id, f"{path}: ticket is todo/")
    git(pod.main, "worktree", "prune", check=False)
    result("GC", found=found, applied=applied, mode="apply" if args.apply else "dry-run")
    return 0


# --------------------------------------------------------------------- main
def factory_only(fn):
    def run_(args, pod: Pod) -> int:
        if not pod.policy:
            raise Refused("this command needs the factory profile (.agentic-kit/policy.json)")
        return fn(args, pod)
    return run_


def parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description="Ticket and PR flow for the agentic pod.")
    ap.add_argument("--base", help="default branch (default: main, or config.json)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def add(name, fn, ident=True):
        p = sub.add_parser(name)
        if ident:
            p.add_argument("id")
        p.set_defaults(fn=fn)
        return p

    add("validate", cmd_validate, False)
    add("status", cmd_status, False)
    cl = add("claim", cmd_claim)
    cl.add_argument("--no-env", action="store_true")
    cl.add_argument("--worker", help="factory: the dispatcher's id of the implementer")
    add("submit", cmd_submit)
    rs = add("review-start", cmd_review_start)
    rs.add_argument("--no-env", action="store_true")
    rs.add_argument("--reviewer", help="factory: the dispatcher's id of the reviewer")
    add("review-end", cmd_review_end)
    rp = add("report", cmd_report)
    rp.add_argument("file")
    rp.add_argument("--reviewer")
    fx = add("fix", cmd_fix)
    fx.add_argument("--ci-failed", action="store_true")
    fx.add_argument("--no-env", action="store_true")
    fx.add_argument("--worker")
    fx.add_argument("--class", dest="failure_class", choices=["infra", "environment", "flake", "secret"],
                    help="factory: a CI failure the Fixer must not take")
    add("merge", cmd_merge).add_argument("--approve-risk", action="store_true")
    add("finish", cmd_finish)
    add("gc", cmd_gc, False).add_argument("--apply", action="store_true")
    add("approve-spec", factory_only(factory.cmd_approve_spec), False).add_argument("path")
    pr = add("plan-reserve", factory_only(factory.cmd_plan_reserve), False)
    pr.add_argument("project")
    pr.add_argument("--role", required=True, choices=["product", "planner", "spike"])
    pr.add_argument("--dispatch-id", required=True)
    for name in ("--spec", "--question", "--owner", "--evidence"):
        pr.add_argument(name)
    pc = add("plan-record", factory_only(factory.cmd_plan_record), False)
    pc.add_argument("project")
    pc.add_argument("--dispatch-id", required=True)
    pc.add_argument("--result", required=True)
    pc.add_argument("--verdict", required=True, choices=["answered", "unresolved", "done"])
    add("accept", factory_only(factory.cmd_accept))
    add("sync", factory_only(factory.cmd_sync)).add_argument("--worker")
    sp = add("stop", factory_only(factory.cmd_stop))
    sp.add_argument("--worker", required=True)
    sp.add_argument("--attempt", required=True, type=int, help="the number claim, fix, sync or decide printed")
    sp.add_argument("--outcome", required=True, choices=["blocked", "question"])
    sp.add_argument("--reason", required=True)
    de = add("decide", factory_only(factory.cmd_decide))
    de.add_argument("action", choices=["resume", "accept-definition", "investigated-flake", "manual-verified"])
    de.add_argument("--note", required=True)
    de.add_argument("--worker", help="the dispatcher's id of the fresh implementer that continues")
    de.add_argument("--exception", dest="exceptions", action="append", metavar="CRITERION",
                    help="manual-verified: a manual check accepted as an exception, not as passed")
    de.add_argument("--public-summary", help="manual-verified: one line written to be shown on the PR")
    add("migrate", factory_only(factory.cmd_migrate))
    ob = add("outbox", factory_only(factory.cmd_outbox), False)
    ob.add_argument("--receipt", nargs=2, metavar=("KEY", "URL"))
    ob.add_argument("--publish", metavar="KEY", help="post one review comment intent, if the policy allows it")
    return ap


def lock_factory(pod: Pod):
    """One state-changing command at a time: claim checks (overlap, max_parallel)
    and the move are not atomic together, so parallel claims could all pass."""
    fh = open(pod.factory / ".lock", "w")
    deadline = time.monotonic() + LOCK_WAIT
    while True:
        try:
            fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return fh  # held until the process exits
        except OSError:
            if time.monotonic() > deadline:
                raise Refused(f"another pod.py command has held the factory lock for {LOCK_WAIT}s: try again")
            time.sleep(0.1)


def main() -> int:
    args = parser().parse_args()
    try:
        pod = Pod(args.base)
        lock = lock_factory(pod) if args.cmd not in ("status", "validate") else None  # noqa: F841
        return args.fn(args, pod)
    except policy.PolicyError as exc:
        result("REFUSED", reason=f"configuration: {exc}")
        return EXIT_REFUSED
    except Refused as exc:
        result("REFUSED", reason=str(exc).replace("\n", " | "))
        return EXIT_REFUSED


if __name__ == "__main__":
    sys.exit(main())
