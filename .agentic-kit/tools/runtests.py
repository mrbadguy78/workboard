#!/usr/bin/env python3
"""Run a ticket's focused tests and record the evidence (factory PR flow).

Run by the worker (Implementer or Fixer), in its isolated environment, from
the task worktree:

    runtests.py <ticket file> --red                 record the failing-first run (uncommitted is fine)
    runtests.py <ticket file> --baseline            record the passing run before a refactor
    runtests.py <ticket file> --map <mapping.json>  run on the committed tree

The commands come from the policy in the main checkout, never from the
worktree. `pod.py submit` checks the evidence against the pushed tree. The
file is written by the worker, so it is not proof against a hostile worker:
CI remains the gate.

Every run records "head" (the parent commit), "snapshot" (a digest of the
working files: tracked, plus untracked and not ignored; see snapshot()) and
"test_source" (the hashes of the test files the selector names). A failing run
counts for submit only while test_source is the same in the passing run and
the snapshot is not. Runners that name no test file (test_source null) and
records without a snapshot need a mapping exception instead.

A baseline is a passing run on the production source of the ticket's
base_commit: only test files may differ from it. submit needs one for a
refactor, with the same test_source as the final passing run. No exception
replaces it. A selector whose file does not exist yet is skipped.

The snapshot is
not a Docker image digest: it says nothing about what an image contains.

mapping.json:
    {"changes": [{"symbol": "src/x.py::name", "behaviour": "...", "tests": [0],
                  "ac": ["AC-1"], "exception": "why no failing-first run",
                  "no_behaviour_change": "why"}],
     "alternative": "evidence for a ticket with alternative_evidence"}
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import policy  # noqa: E402
from taskgit import Refused, git, result, yaml  # noqa: E402

SECRET_ENV = re.compile(r"(TOKEN|SECRET|PASSWORD|CREDENTIAL|API_KEY|PRIVATE_KEY)|^(AWS_|GH_|SSH_)")
TIMEOUT = 1800
SCHEMA = "worktree-manifest-v1"
# untracked files with these names are listed in the snapshot, never read
SECRET_FILE = re.compile(r"(?i)(^|/)(\.env[^/]*|\.netrc|credentials\.json|id_(rsa|ed25519)[^/]*|[^/]*\.(pem|key|p12|pfx))$")


def evidence_path(worktree: Path) -> Path:
    return Path(git(worktree, "rev-parse", "--path-format=absolute", "--git-dir")) / "agentic-evidence.json"


def _listed(wt: Path, *args: str) -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z", *args], cwd=wt, capture_output=True, check=True).stdout
    return [os.fsdecode(p) for p in out.split(b"\0") if p]


def snapshot(wt: Path) -> tuple[dict, dict]:
    """Identity of the working source, and its manifest {path: "mode sha256"}.

    Covers the files on disk that are tracked, or untracked and not ignored.
    A deleted file is absent. A link is its target text, never followed; a
    submodule or nested repository is named but its content is not covered.
    Read only: the index, refs and object store are not written."""
    wt = wt.resolve()
    tracked = set(_listed(wt, "--cached"))
    untracked = set(_listed(wt, "--others", "--exclude-standard")) - tracked
    excluded = sorted(p for p in untracked if SECRET_FILE.search(p))
    files = {}
    for rel in sorted((tracked | untracked) - set(excluded)):
        path = wt / rel
        try:
            mode = path.lstat().st_mode
            if os.path.realpath(path.parent) != str(path.parent):
                files[rel] = "behind-a-link not-covered"
            elif stat.S_ISLNK(mode):
                files[rel] = "120000 " + hashlib.sha256(os.fsencode(os.readlink(path))).hexdigest()
            elif stat.S_ISREG(mode):
                kind = "100755" if mode & 0o100 else "100644"
                files[rel] = f"{kind} {hashlib.sha256(path.read_bytes()).hexdigest()}"
            else:
                files[rel] = "not-a-file not-covered"
        except (FileNotFoundError, NotADirectoryError):
            continue
    digest = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()
    return {"schema": SCHEMA, "digest": digest, "count": len(files), "excluded": excluded}, files


def test_source(selector: dict, wt: Path, files: dict) -> dict | None:
    """Hashes of the test files a selector names, or None when it names none.

    One file for `file` and `path::node` selectors and dotted unittest ids;
    the *_test.go files for a go package. Helpers and fixtures are not bound."""
    names = []
    tid = selector.get("test_id")
    if selector.get("file"):
        names = [selector["file"]]
    elif isinstance(tid, str) and "::" in tid:
        names = [tid.split("::")[0]]
    elif isinstance(tid, str):
        parts = tid.split(".")
        for n in range(len(parts), 0, -1):
            candidate = "/".join(parts[:n]) + ".py"
            if candidate in files:
                names = [candidate]
                break
    elif selector.get("package"):
        pkg = os.path.normpath(selector["package"])
        names = [p for p in files if p.endswith("_test.go") and os.path.dirname(p) == ("" if pkg == "." else pkg)]
    found = {}
    for name in names:
        rel = os.path.normpath(name)
        real = os.path.relpath(os.path.realpath(wt / rel), os.path.realpath(wt))
        for key in (rel, real):
            if not files.get(key, "").startswith("1"):
                return None
            found[key] = files[key]
    if not found:
        return None
    digest = hashlib.sha256(json.dumps(found, sort_keys=True).encode()).hexdigest()
    return {"digest": digest, "files": found}


def production_changes(wt: Path, base: str) -> list[str]:
    """Files other than tests that differ on disk from the commit `base`."""
    from factory import TEST_PATH  # the rule submit uses to find production code
    out = subprocess.run(["git", "--no-optional-locks", "diff", "-z", "--no-renames", "--name-only", base, "--"],
                         cwd=wt, capture_output=True, check=True).stdout
    paths = {os.fsdecode(p) for p in out.split(b"\0") if p} | set(_listed(wt, "--others", "--exclude-standard"))
    return sorted(p for p in paths if not TEST_PATH.search(p))


def not_written_yet(pol: dict, selector: dict, wt: Path) -> bool:
    """A valid selector whose named test file does not exist in the worktree."""
    policy.command(pol, selector, wt, must_exist=False)
    name = selector.get("file") or str(selector.get("test_id") or "").partition("::")[0]
    return ("file" in selector or "::" in str(selector.get("test_id"))) and not (wt / name).exists()


def run_one(argv: list[str], cwd: Path, spec: object) -> dict:
    env = {k: v for k, v in os.environ.items() if not SECRET_ENV.search(k)}
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    try:
        proc = subprocess.run(argv, cwd=cwd, env=env, capture_output=True, text=True, timeout=TIMEOUT)
        code, out = proc.returncode, proc.stdout + "\n" + proc.stderr
    except (OSError, subprocess.TimeoutExpired) as exc:
        code, out = 127, str(exc)
    print(out[-4000:])
    return {"argv": argv, "exit": code, "ran": policy.tests_ran(argv, out, spec),
            "failed": policy.assertion_failed(out, code),
            "output_sha256": hashlib.sha256(out.encode()).hexdigest()}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("ticket")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--red", action="store_true")
    mode.add_argument("--baseline", action="store_true")
    mode.add_argument("--map")
    args = ap.parse_args()
    from factory import stamp
    try:
        wt = Path(git(Path.cwd(), "rev-parse", "--show-toplevel"))
        common = Path(git(wt, "rev-parse", "--path-format=absolute", "--git-common-dir"))
        pol = policy.load(common.parent)
        text = Path(args.ticket).read_text(encoding="utf-8")
        front = re.match(r"\A---\n(.*?)\n---", text, re.S)
        if not front:
            raise Refused(f"{args.ticket}: no front matter")
        meta = yaml.safe_load(front.group(1))
        # the controller's record, when the ticket is in its factory
        record = Path(args.ticket).resolve().parent.parent.parent / "controller" / "tickets" / f"{meta['id']}.json"
        attempt = (json.loads(record.read_text(encoding="utf-8")) if record.is_file() else {}).get("attempt")
        if attempt and not attempt["closed"]:
            if attempt["stopped"]:
                raise Refused(f"attempt {attempt['n']} was stopped: {attempt['stopped']['reason']}")
            if stamp() > attempt["deadline"]:
                raise Refused(f"attempt {attempt['n']} passed its deadline {attempt['deadline']}: "
                              "commit what you have and return BLOCKED")
        out = evidence_path(wt)
        old = json.loads(out.read_text()) if out.is_file() else {}
        if old.get("ticket") != meta["id"]:
            old = {}
        base = None
        if args.baseline:
            base = meta.get("base_commit")
            if not base:
                raise Refused("the ticket has no base_commit: claim it first")
            edited = production_changes(wt, base)
            if edited:
                raise Refused(f"a baseline needs the production source of {base[:9]}, only tests may differ. "
                              f"Changed: {', '.join(edited[:5])}")
        elif not args.red and git(wt, "--no-optional-locks", "status", "--porcelain"):
            raise Refused("commit the work first: evidence is tied to the committed tree")
        head, tree = git(wt, "rev-parse", "HEAD"), git(wt, "rev-parse", "HEAD^{tree}")
        runs = []
        selectors = meta.get("tests") or []
        total = len(selectors)
        if args.baseline:
            later = [s for s in selectors if not_written_yet(pol, s, wt)]
            for selector in later:
                print(f"note: not in the baseline, its file does not exist yet: {json.dumps(selector)}")
            selectors = [s for s in selectors if s not in later]
        # resolve every selector first: one refusal means nothing is spawned
        argvs = [policy.command(pol, selector, wt) for selector in selectors]
        for selector, argv in zip(selectors, argvs):
            before, files = snapshot(wt)
            source = test_source(selector, wt, files)
            run = run_one(argv, wt, pol["testing"]["runners"][selector["runner"]])
            changed = snapshot(wt)[0]["digest"] != before["digest"]
            if changed:
                print(f"warning: the source changed during the run of {' '.join(argv)}")
            run.update(head=head, head_tree=tree, snapshot=before, test_source=source,
                       input_changed=changed)
            runs.append(run)
            if changed:
                # The remaining selectors would run against a different input.
                break
        data = {"version": 1, "ticket": meta["id"], "red": old.get("red", []),
                "baseline": old.get("baseline", [])}
        kept = {k: old[k] for k in ("tree", "runs", "changes", "alternative") if k in old}
        if args.baseline:
            passing = [dict(r, base=base) for r in runs if r["exit"] == 0 and r["ran"] > 0 and not r["input_changed"]]
            data["baseline"] += passing
            for r in passing:
                if not r["test_source"]:
                    print(f"note: no test file is named by {' '.join(r['argv'])}: submit cannot use this baseline")
            data.update(kept)
        elif args.red:
            failures = [r for r in runs if r["failed"] and r["ran"] > 0 and not r["input_changed"]]
            data["red"] += failures
            for r in failures:
                if not r["test_source"]:
                    print(f"note: no test file is named by {' '.join(r['argv'])}: submit needs an exception")
            data.update(kept)
        else:
            mapping = json.loads(Path(args.map).read_text()) if args.map else {}
            data.update(tree=tree, runs=runs, changes=mapping.get("changes", []),
                        alternative=mapping.get("alternative"))
        out.write_text(json.dumps(data, indent=1), encoding="utf-8")
    except (Refused, policy.PolicyError, OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        result("BLOCKED", reason=str(exc).replace("\n", " "))
        return 1
    if args.baseline:
        result("BASELINE" if passing else "NOT_BASELINE", passing=len(passing), selectors=total)
        return 0 if passing else 1
    if args.red:
        failing = len(failures)
        result("RED" if failing else "NOT_RED", failing=failing)
        return 0 if failing else 1
    good = all(r["exit"] == 0 and r["ran"] > 0 and not r["input_changed"] for r in runs)
    result("PASS" if good else "FAIL", runs=len(runs), tree=tree[:9])
    return 0 if good else 1


if __name__ == "__main__":
    sys.exit(main())
