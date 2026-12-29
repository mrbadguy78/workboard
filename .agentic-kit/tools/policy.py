#!/usr/bin/env python3
"""Versioned project policy for the factory PR flow, and safe test selection.

The policy is read from the main checkout (.agentic-kit/policy.json), never
from a task worktree or a review snapshot. Test commands are argv templates
from that file: tickets only choose a runner and give selector values, which
are validated here. Nothing is ever run through a shell.
"""
from __future__ import annotations

import json
import os
import posixpath
import re
from pathlib import Path

# Shared safety limits. A project may configure less, never more.
MAX_ROUNDS = 3
MAX_REPAIRS = 2
MAX_SYNCS = 5
DEFAULT_SYNCS = 2  # for policies written before review.max_syncs
MAX_REVISIONS = 1
MAX_CLARIFICATIONS = 1
MAX_SPIKE_MINUTES = 240
MAX_CORRECTIONS = 3
MAX_ATTEMPT_MINUTES = 480
DEFAULT_EXECUTION = {"attempt_minutes": 120, "max_corrections": 1}  # for policies without "execution"

PLACEHOLDERS = {"{test_file}", "{file}", "{test_id}", "{filter}", "{package}"}
# Programs that hide what runs: a suite alias or a shell cannot be a runner.
ALIASES = {"make", "gmake", "npm", "pnpm", "yarn", "tox", "nox", "just", "composer", "sh", "bash", "zsh",
           "dash", "env", "xargs", "sudo", "eval"}
TEST_NAME = r"(?:Test|Fuzz|Example|test_?)[A-Za-z0-9]\w*"
FILTER_RE = re.compile(rf"\^?\(?{TEST_NAME}(?:\|{TEST_NAME})*\)?\$?")


class PolicyError(Exception):
    """The policy or a selector is not acceptable. Nothing was run."""


def profile(root: Path) -> str:
    path = Path(root) / ".agentic-kit" / "profile"
    return path.read_text(encoding="utf-8").strip() if path.is_file() else ""


def _keys(data: object, where: str, allowed: set[str], required: set[str]) -> dict:
    if not isinstance(data, dict):
        raise PolicyError(f"policy {where or 'root'} must be an object")
    prefix = f"{where}." if where else ""
    for key in data:
        if key not in allowed:
            raise PolicyError(f"policy has unknown key '{prefix}{key}'")
    for key in sorted(required):
        if key not in data:
            raise PolicyError(f"policy is missing '{prefix}{key}'")
    return data


def _int(data: dict, where: str, key: str, low: int, high: int) -> None:
    value = data[key]
    if type(value) is not int or not low <= value <= high:
        raise PolicyError(f"policy {where}.{key} must be a whole number from {low} to {high}, got {value!r}")


# What a known test tool may be given besides selector placeholders. Anything
# else is refused: a flag or a literal target can widen the run.
SELECTORS = {"{test_file}", "{file}", "{test_id}"}
RULES = {  # tool: (switches, flags with a value, filter flag)
    "pytest": ({"-q", "-v", "-vv", "-x", "-s", "-l", "-ra", "-rA", "--no-header", "--no-cov", "--strict-markers",
                "--disable-warnings", "--exitfirst", "--quiet", "--verbose"},
               {"--tb", "--maxfail", "--color", "-p", "-n", "-c"}, "-k"),
    "unittest": ({"-v", "-q", "-f", "-b", "--failfast", "--buffer", "--locals", "--verbose", "--quiet"},
                 set(), "-k"),
    "phpunit": ({"-v", "--verbose", "--no-coverage", "--testdox", "--stop-on-failure", "--stop-on-error",
                 "--do-not-cache-result", "--fail-on-warning", "--fail-on-risky", "--no-progress",
                 "--display-warnings", "--display-deprecations"},
                {"--colors", "-c", "--configuration", "--bootstrap"}, "--filter"),
    "go": ({"-v", "-race", "-failfast", "-short", "-cover", "-vet=off"},
           {"-count", "-timeout", "-tags", "-mod"}, "-run"),
}
# values that must be one plain word or file, never a directory or a list of targets
VALUES = {"-p": r"no:\w+", "-n": r"\d+|auto", "-c": r"[\w./-]+\.\w+", "--configuration": r"[\w./-]+\.\w+",
          "--bootstrap": r"[\w./-]+\.\w+"}


def _tool(argv: list[str]) -> tuple[str | None, int, bool]:
    """(known tool, index of its first argument, is it the program itself)."""
    for i, arg in enumerate(argv):
        base = os.path.basename(arg)
        if base in ("pytest", "py.test", "phpunit"):
            name = "phpunit" if base == "phpunit" else "pytest"
            if i > 1 and argv[i - 1] == "-m":
                direct = i == 2 and bool(re.fullmatch(r"(?i)python[\d.]*", os.path.basename(argv[0])))
            elif i == 1 and name == "phpunit" and os.path.basename(argv[0]) == "php":
                direct = True
            else:
                direct = i == 0
            return name, i + 1, direct
        if arg == "unittest" and i and argv[i - 1] == "-m":
            return "unittest", i + 1, i == 2 and bool(re.fullmatch(r"(?i)python[\d.]*", os.path.basename(argv[0])))
        if base == "go" and argv[i + 1:i + 2] == ["test"]:
            return "go", i + 2, i == 0
    return None, 1, True


def _broad(token: str) -> bool:
    """A literal that can select more than the ticket's own selector."""
    value = token.split("=", 1)[-1] if token.startswith("-") else token
    if token in ("--all", "--all-targets", "--workspace"):
        return True
    return (value in (".", "./", "tests", "spec", "src", "all") or "..." in value or value.endswith("/")
            or any(c in value for c in "*?"))


def _scope(where: str, argv: list[str], explicit: bool) -> None:
    """Refuse a template that can run more than its selectors name."""
    tool, start, direct = _tool(argv)
    if not direct and not explicit:
        raise PolicyError(f"{where}: wrapped test commands need the {{\"argv\", \"ran_pattern\"}} form")
    if tool is None:
        if not explicit:
            raise PolicyError(f"{where}: '{argv[0]}' is not a supported test tool; name a project runner with "
                              "{\"argv\": [...], \"ran_pattern\": \"...\"}")
        for arg in argv[1:]:
            if "{" not in arg and _broad(arg):
                raise PolicyError(f"{where}: '{arg}' can select more than the selector")
        return
    for arg in argv[1:start]:
        if "{" in arg or _broad(arg) or os.path.basename(arg) in ALIASES:
            raise PolicyError(f"{where}: '{arg}' is not allowed before the test tool")
    switches, valued, filter_flag = RULES[tool]
    targets, filters, i = [], 0, start
    while i < len(argv):
        arg = argv[i]
        flag, eq, value = arg.partition("=") if arg.startswith("-") else (arg, "", "")
        if arg in switches:
            pass
        elif flag == filter_flag:
            if not eq:
                i += 1
                value = argv[i] if i < len(argv) else ""
            if value != "{filter}":
                raise PolicyError(f"{where}: {filter_flag} takes only {{filter}}")
            filters += 1
        elif flag in valued:
            if not eq:
                i += 1
                value = argv[i] if i < len(argv) else ""
            if not re.fullmatch(VALUES.get(flag, r"[\w:,]+"), value) or _broad(value):
                raise PolicyError(f"{where}: bad value '{value}' for {flag}")
        elif tool == "go" and arg == "{package}":
            targets.append(arg)
        elif tool != "go" and (arg in SELECTORS or arg.split("::")[0] in ("{test_file}", "{file}")):
            targets.append(arg)
        else:
            raise PolicyError(f"{where}: '{arg}' is not an allowed {tool} argument (extra targets and unknown "
                              "flags can widen the run)")
        i += 1
    if tool == "go" and (targets != ["{package}"] or filters != 1):
        raise PolicyError(f"{where}: a go runner needs exactly one {{package}} and one -run {{filter}}")
    if not targets:
        raise PolicyError(f"{where}: a {tool} runner needs a file or test id placeholder; a filter alone "
                          "searches the whole suite")


def _runner(name: str, spec: object) -> None:
    where = f"policy testing.runners.{name}"
    argv = spec.get("argv") if isinstance(spec, dict) else spec
    if isinstance(spec, dict):
        if not {"argv", "ran_pattern"} <= set(spec) <= {"argv", "ran_pattern", "selector"}:
            raise PolicyError(f"{where} must have 'argv' and 'ran_pattern', and optionally 'selector'")
        try:
            if re.compile(spec["ran_pattern"]).groups != 1:
                raise PolicyError(f"{where}.ran_pattern needs one group holding the number of tests")
        except (re.error, TypeError):
            raise PolicyError(f"{where}.ran_pattern is not a regular expression")
    if not (isinstance(argv, list) and argv and all(isinstance(a, str) and a for a in argv)):
        raise PolicyError(f"{where} must be a non-empty list of strings")
    if os.path.basename(argv[0]) in ALIASES or "-c" in argv[1:2] or "{" in argv[0]:
        raise PolicyError(f"{where}: '{argv[0]}' can hide a full suite; name the test tool itself")
    used = [p for a in argv for p in re.findall(r"\{[^}]*\}", a)]
    if not used:
        raise PolicyError(f"{where} needs a selector placeholder, or it always runs the same suite")
    for p in used:
        if p not in PLACEHOLDERS:
            raise PolicyError(f"{where}: unknown placeholder {p} (use {', '.join(sorted(PLACEHOLDERS))})")
    _scope(where, argv, isinstance(spec, dict))
    if isinstance(spec, dict) and "selector" in spec:
        _constraint(where, used, spec["selector"])


def _constraint(where: str, used: list[str], rule: object) -> None:
    """A project's own limit on file and test id selectors: data, never a command."""
    where = f"{where}.selector"
    prefix = where.removeprefix("policy ")
    data = _keys(rule, prefix, {"pattern", "under"}, {"pattern", "under"})
    if not set(used) & SELECTORS or set(used) - SELECTORS:
        raise PolicyError(f"{where} applies only to runners taking {', '.join(sorted(SELECTORS))}")
    pattern, under = data["pattern"], data["under"]
    try:
        if not (isinstance(pattern, str) and pattern):
            raise re.error("empty")
        re.compile(pattern)
    except re.error as exc:
        raise PolicyError(f"{where}.pattern is not a usable regular expression: {exc}")
    if _relative(under, f"{where}.under") != posixpath.normpath(under) or under == ".":
        raise PolicyError(f"{where}.under must name a test directory such as 'tests'")


def _constrain(rule: dict, value: str, root: Path, must_exist: bool) -> None:
    """Refuse a file or test id outside the project's selector rule. Reads no
    code, so it cannot tell whether a well-formed node name exists."""
    what = f"selector '{value}'"
    if not re.fullmatch(rule["pattern"], value):
        raise PolicyError(f"{what} does not match the runner's selector.pattern")
    rel = _relative(value.split("::", 1)[0], f"{what}: path")
    if rel != posixpath.normpath(rel) or not rel.startswith(rule["under"] + "/"):
        raise PolicyError(f"{what} is not a plain path under '{rule['under']}/'")
    path = Path(root)
    for part in rel.split("/"):
        path = path / part
        if path.is_symlink():
            raise PolicyError(f"{what} goes through a symlink")
    if not path.is_file() and (must_exist or path.exists()):
        raise PolicyError(f"{what}: '{rel}' does not exist or is not a regular file")


def validate(data: object) -> dict:
    top = _keys(data, "", {"version", "mode", "planning", "review", "testing", "ci", "issues", "authority",
                           "execution"},
                {"version", "mode", "planning", "review", "testing", "ci", "issues"})
    if top["version"] != 1 or type(top["version"]) is not int:
        raise PolicyError(f"policy version {top['version']!r} is not supported (this kit reads version 1)")
    if top["mode"] != "pr":
        raise PolicyError(f"policy mode must be 'pr', got {top['mode']!r}")
    names = {"clarifications", "revisions", "spike_minutes"}
    plan = _keys(top["planning"], "planning", names, names)
    _int(plan, "planning", "clarifications", 0, MAX_CLARIFICATIONS)
    _int(plan, "planning", "revisions", 0, MAX_REVISIONS)
    _int(plan, "planning", "spike_minutes", 1, MAX_SPIKE_MINUTES)
    names = {"max_rounds", "max_repairs"}
    review = {"max_syncs": DEFAULT_SYNCS, **_keys(top["review"], "review", names | {"max_syncs"}, names)}
    _int(review, "review", "max_rounds", 1, MAX_ROUNDS)
    _int(review, "review", "max_repairs", 0, MAX_REPAIRS)
    _int(review, "review", "max_syncs", 0, MAX_SYNCS)
    execution = {**DEFAULT_EXECUTION, **_keys(top.get("execution", {}), "execution", set(DEFAULT_EXECUTION), set())}
    _int(execution, "execution", "attempt_minutes", 1, MAX_ATTEMPT_MINUTES)
    _int(execution, "execution", "max_corrections", 0, MAX_CORRECTIONS)
    testing = _keys(top["testing"], "testing", {"local_scope", "runners"}, {"local_scope", "runners"})
    if testing["local_scope"] != "targeted":
        raise PolicyError("policy testing.local_scope must be 'targeted': CI runs the full suite")
    if not isinstance(testing["runners"], dict) or not testing["runners"]:
        raise PolicyError("policy testing.runners is empty: configure at least one focused test command "
                          "in .agentic-kit/policy.json")
    for name, spec in testing["runners"].items():
        _runner(name, spec)
    ci = _keys(top["ci"], "ci", {"required_checks"}, {"required_checks"})
    checks = ci["required_checks"]
    if not isinstance(checks, list) or not checks:
        raise PolicyError("policy ci.required_checks is empty: list the CI check names that must succeed")
    seen = set()
    for c in checks:
        ok = (isinstance(c, str) and c.strip()) or (
            isinstance(c, dict) and set(c) == {"name", "app"} and all(isinstance(v, str) and v for v in c.values()))
        if not ok:
            raise PolicyError("policy ci.required_checks entries are a name, or {\"name\": ..., \"app\": ...}")
        name = c if isinstance(c, str) else c["name"]
        if name in seen:
            raise PolicyError(f"policy ci.required_checks lists '{name}' twice")
        seen.add(name)
    issues = _keys(top["issues"], "issues", {"destination", "publish_reviews"}, {"destination"})
    if issues["destination"] != "outbox":
        raise PolicyError("policy issues.destination must be 'outbox'")
    # off by default: review summaries stay local until the project owner opts in
    issues = {**issues, "publish_reviews": issues.get("publish_reviews", False)}
    if type(issues["publish_reviews"]) is not bool:
        raise PolicyError("policy issues.publish_reviews must be true or false")
    if "authority" in top:
        auth = _keys(top["authority"], "authority", {"approvers"}, {"approvers"})
        if not (isinstance(auth["approvers"], list) and all(isinstance(a, str) and a for a in auth["approvers"])):
            raise PolicyError("policy authority.approvers must be a list of GitHub logins")
    return {**top, "review": review, "execution": execution, "issues": issues}


def load(root: Path) -> dict:
    path = Path(root) / ".agentic-kit" / "policy.json"
    if not path.is_file():
        raise PolicyError(f"{path} is missing: the factory profile needs a project policy")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError) as exc:
        raise PolicyError(f"{path} is not valid JSON: {exc}")
    return validate(data)


def check_names(pol: dict) -> list[str]:
    return [c if isinstance(c, str) else c["name"] for c in pol["ci"]["required_checks"]]


def check_config(pol: dict, config: dict) -> None:
    """Keys that also exist in the factory's config.json must say the same thing.
    The old max_attempts counts the first implementation: 3 means 2 repairs."""
    if "max_attempts" in config:
        repairs = int(config["max_attempts"]) - 1
        if repairs != pol["review"]["max_repairs"]:
            raise PolicyError(f"config.json max_attempts={config['max_attempts']} means {repairs} repairs, "
                              f"but policy review.max_repairs={pol['review']['max_repairs']}: remove max_attempts")
    if config.get("required_checks") and sorted(config["required_checks"]) != sorted(check_names(pol)):
        raise PolicyError("config.json required_checks differs from policy ci.required_checks: "
                          "remove it from config.json")


# ------------------------------------------------------------ test selectors
def _relative(value: object, what: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise PolicyError(f"{what} must be a non-empty string")
    if value.startswith(("-", "/", "~")) or ".." in value or re.search(r"[*?\[\]{}\s\\]|\x00", value):
        raise PolicyError(f"{what} '{value}' must be a plain repository-relative path, with no flags or globs")
    return value


def _inside(root: Path, rel: str, what: str) -> Path:
    real, base = (root / rel).resolve(), root.resolve()
    if real != base and base not in real.parents:
        raise PolicyError(f"{what} '{rel}' leaves the repository (symlink)")
    return real


def command(pol: dict, selector: dict, root: Path, must_exist: bool = True) -> list[str]:
    """The trusted argv for one ticket selector, or PolicyError."""
    if not isinstance(selector, dict):
        raise PolicyError("a test selector must be a mapping")
    name = selector.get("runner")
    spec = pol["testing"]["runners"].get(name) if isinstance(name, str) else None
    if spec is None:
        raise PolicyError(f"unsupported test runner '{name}' (configured: {', '.join(pol['testing']['runners'])})")
    _runner(name, spec)  # never trust that the policy went through validate()
    argv = spec["argv"] if isinstance(spec, dict) else spec
    tool, _, _ = _tool(argv)
    if tool is None:
        for arg in argv[1:]:
            literal = arg.split("=", 1)[-1]
            if "{" not in arg and literal and not literal.startswith(("-", "/")) and (Path(root) / literal).is_dir():
                raise PolicyError(f"runner '{name}': '{arg}' is a directory and can widen the run")
    text = " ".join(argv)
    values: dict[str, str] = {}
    rule = spec.get("selector") if isinstance(spec, dict) else None
    file = selector.get("file")
    if "{test_file}" in text or "{file}" in text:
        if rule and isinstance(file, str):
            _constrain(rule, file, Path(root), must_exist)
        rel = _relative(file, "selector file")
        real = _inside(Path(root), rel, "selector file")
        if real.is_dir() or rel.rstrip("/") != rel or "." not in Path(rel).name:
            raise PolicyError(f"selector file '{rel}' is not a single file")
        if Path(rel).name == "__init__.py":
            raise PolicyError(f"selector file '{rel}' stands for a whole package")
        if must_exist and not real.is_file():
            raise PolicyError(f"selector file '{rel}' does not exist")
        values["{test_file}"] = values["{file}"] = rel
    if "{package}" in text:
        pkg = _relative(selector.get("package"), "selector package")
        if "..." in pkg or pkg in (".", "./"):
            raise PolicyError(f"selector package '{pkg}' selects more than one package")
        _inside(Path(root), pkg, "selector package")
        values["{package}"] = pkg
    if "{filter}" in text:
        flt = selector.get("filter")
        if not isinstance(flt, str) or not FILTER_RE.fullmatch(flt):
            raise PolicyError(f"selector filter {flt!r} must name tests (for example ^TestVatOnZero$)")
        values["{filter}"] = flt
    if "{test_id}" in text:
        tid = selector.get("test_id")
        chars = r"\w./:\[\]" + (",+" if rule else "") + "-"  # parametrized ids, if the project's pattern allows them
        if not isinstance(tid, str) or not re.fullmatch(rf"[A-Za-z0-9_][{chars}]*", tid) or ".." in tid \
                or "..." in tid or not re.search(r"(::|\.|:)", tid):
            raise PolicyError(f"selector test_id {tid!r} must name one test")
        if tool == "pytest" and not ("::" in tid and tid.split("::")[0].endswith(".py")):
            raise PolicyError(f"selector test_id {tid!r} must be a node such as tests/test_a.py::test_x")
        if tool == "unittest" and not re.fullmatch(r"(.*[.:])?(test\w*|[A-Z]\w*)", tid):
            raise PolicyError(f"selector test_id {tid!r} must end in a test module, class or method")
        if rule:
            _constrain(rule, tid, Path(root), must_exist)
        values["{test_id}"] = tid
    used = {"{test_file}": "file", "{file}": "file", "{package}": "package",
            "{filter}": "filter", "{test_id}": "test_id"}
    allowed = {"runner", "ac"} | {used[p] for p in values}
    extra = sorted(set(selector) - allowed)
    if extra:
        raise PolicyError(f"runner '{name}' does not take: {', '.join(extra)}")
    out = []
    for arg in argv:
        for key, value in values.items():
            arg = arg.replace(key, value)
        out.append(arg)
    return out


def assertion_failed(output: str, code: int) -> bool:
    """Did a test fail, as opposed to setup, collection or the runner itself?

    pytest, unittest and phpunit summaries are read for failures as distinct
    from errors. Other output (go, project runners) is judged by exit 1 alone."""
    if code != 1:
        return False
    pytest = re.findall(r"^.*\b\d+ (?:passed|failed|errors?|skipped|xfailed|xpassed|deselected)\b.*\bin [\d.]+s.*$",
                        output, re.M)
    if pytest:
        return any(re.search(r"\b\d+ failed\b", line) for line in pytest)
    unit = re.findall(r"^FAILED \((.*)\)\s*$", output, re.M)
    if unit:
        return any("failures=" in s or "unexpected successes=" in s for s in unit)
    return not (re.search(r"^ERRORS!", output, re.M) and not re.search(r"Failures: [1-9]", output))


def tests_ran(argv: list[str], output: str, spec: object = None) -> int:
    """How many tests the output reports. 0 when unknown: no evidence, no pass."""
    if isinstance(spec, dict):
        patterns = [spec["ran_pattern"]]
    else:
        words = " ".join(argv)
        if "pytest" in words:
            patterns = [r"(\d+) (?:passed|failed|xpassed)"]
        elif "phpunit" in words:
            patterns = [r"OK \((\d+) tests?", r"^Tests: (\d+)"]
        elif os.path.basename(argv[0]) == "go":
            return len(re.findall(r"^\s*--- (?:PASS|FAIL):", output, re.M))
        elif "unittest" in words:  # "Ran N" counts skipped tests too
            skipped = sum(int(n) for n in re.findall(r"^(?:OK|FAILED) \(.*?skipped=(\d+)", output, re.M))
            return max(0, sum(int(n) for n in re.findall(r"^Ran (\d+) tests?", output, re.M)) - skipped)
        else:
            return 0
    return sum(int(n) for p in patterns for n in re.findall(p, output, re.M))
