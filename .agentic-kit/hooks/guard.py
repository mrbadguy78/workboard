#!/usr/bin/env python3
"""PreToolUse guard for the agentic workflow (Claude Code).

Reads the hook input as JSON on stdin and decides:
  - exit 0, no output            allow (normal permission rules still apply)
  - exit 0, JSON "ask" on stdout  ask the user (main session, outward actions)
  - exit 2, reason on stderr     deny (Claude sees the reason)

Why a hook and not only prompts: the rules below are the ones an agent must
never break, and a prompt is guidance, not a guarantee. The guard enforces
them for tool calls; it is not a security boundary (a shell can reach a
file by other means), so the prompts, the sandbox and CI stay in place.

Rules:
  1. Outward or irreversible commands (push, merge a PR, publish, deploy):
     denied for every subagent; the main session is asked, unless a deny
     rule in settings.json already blocks the command (the kit's template
     denies push, PR merge, release and image push: the user runs those).
  2. File writes by the kit's roles are limited to what each role owns
     (see ROLE_POLICY), and so are their Git operations (GIT_FORBIDDEN).
     Commands are matched word by word, so a commit message that mentions
     "push" is not a push. Other agents and the main session are not limited.
  3. Paths listed in .agentic-kit/protected-paths (approved acceptance
     tests, for example) are writable only from the main session. The list
     is read from the checkout, its main checkout and the project dir, so
     it also applies in task worktrees.

Known limits: a here-document fed to a shell on a continued or later line, or
read through `source /dev/stdin`, is treated as data.

Requires Python 3.8+. No third-party packages.
"""
from __future__ import annotations

import fnmatch
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import shlex

# Outward or irreversible commands: (program, subcommand words). A word list
# matches when those words are the first non-option arguments, in order.
OUTWARD = [
    ("git", ["push"], "pushing to a remote"),
    ("git", ["send-pack"], "pushing to a remote"),
    ("gh", ["pr", "merge"], "merging a pull request"),
    ("gh", ["pr", "review"], "reviewing or approving a pull request"),
    ("gh", ["pr", "close"], "closing a pull request"),
    ("gh", ["pr", "reopen"], "reopening a pull request"),
    ("gh", ["pr", "edit"], "editing a pull request, for example its base branch"),
    ("gh", ["run", "rerun"], "re-running CI"),
    ("gh", ["run", "cancel"], "cancelling a CI run"),
    ("gh", ["workflow", "run"], "starting a workflow"),
    ("gh", ["alias"], "defining a gh alias (it can hide any command)"),
    ("gh", ["release", "create"], "publishing a release"),
    ("gh", ["repo", "delete"], "deleting a repository"),
    ("docker", ["push"], "pushing an image"),
    ("docker", ["image", "push"], "pushing an image"),
    ("podman", ["push"], "pushing an image"),
    ("podman", ["image", "push"], "pushing an image"),
    ("npm", ["publish"], "publishing a package"),
    ("pnpm", ["publish"], "publishing a package"),
    ("yarn", ["publish"], "publishing a package"),
    ("yarn", ["npm", "publish"], "publishing a package"),
    ("twine", ["upload"], "publishing a package"),
    ("cargo", ["publish"], "publishing a package"),
    ("gem", ["push"], "publishing a package"),
    ("poetry", ["publish"], "publishing a package"),
    ("terraform", ["apply"], "changing infrastructure"),
    ("terraform", ["destroy"], "changing infrastructure"),
    *[("kubectl", [verb], "changing a cluster")
      for verb in ("apply", "create", "delete", "patch", "replace", "rollout", "scale")],
    *[("helm", [verb], "changing a cluster") for verb in ("install", "upgrade", "uninstall", "rollback")],
]

# Git global options that take a separate value (git -C <dir> status).
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix",
                       "--config-env", "--exec-path"}
WRAPPERS = {"sudo", "command", "exec", "env", "nice", "nohup", "time", "xargs", "timeout", "stdbuf"}
# Wrapper options that take a separate value (sudo -u bob, nice -n 5 ...).
WRAPPER_VALUE_OPTS = {
    "sudo": {"-u", "-g", "-C", "-h", "-p", "-r", "-t", "-U"},
    "nice": {"-n"},
    "xargs": {"-I", "-n", "-P", "-L", "-d", "-E", "-s", "-a"},
    "timeout": {"-s", "-k"},
    "env": {"-u", "-C", "-S"},
    "stdbuf": {"-i", "-o", "-e"},
}
# Global options that take a separate value and can sit before the verb
# (docker --context prod push). The --opt=value form is one word and needs no entry.
PROGRAM_VALUE_OPTS = {
    "docker": {"--context", "-c", "-H", "--host", "--config", "--log-level", "-l"},
    "podman": {"--connection", "-c", "--url", "--root", "--runroot", "--log-level", "--identity",
               "--storage-driver", "--hooks-dir", "--cgroup-manager", "--conmon", "--network-cmd-path"},
    "npm": {"--workspace", "-w", "--prefix", "--registry", "-C", "--userconfig", "--globalconfig"},
    "pnpm": {"--prefix", "--registry", "-C", "--filter", "-F", "--dir", "--config"},
    "yarn": {"--cwd", "--registry", "--cache-folder", "--modules-folder"},
    "gh": {"-R", "--repo", "--hostname"},
}
# gh api options that take a value, so their value is not the endpoint.
GH_API_VALUE_OPTS = {"-X", "--method", "-H", "--header", "-f", "-F", "--field", "--raw-field",
                     "--input", "-q", "--jq", "-t", "--template", "--hostname", "--cache", "-p",
                     "--preview"}
# Programs whose verb may follow options with values the guard does not know
# (npm --otp 123456 publish): match the verb anywhere among the plain words.
VERB_ANYWHERE = {"kubectl", "helm", "terraform", "docker", "podman", "npm", "pnpm", "yarn"}
SHELLS = {"sh", "bash", "zsh", "dash"}
# Shell reserved words that can precede a command (if x; then git push; fi).
RESERVED = {"if", "then", "elif", "else", "fi", "do", "done", "while", "until", "for", "in",
            "case", "esac", "!", "{", "}", "time", "select"}


def _merge_resolution(args: list[str]) -> bool:
    return bool(args) and args[0] in ("--continue", "--abort", "--quit")


def _branch_change(args: list[str]) -> bool:
    """git branch with arguments other than listing ones creates, moves or deletes a branch."""
    listing = {"-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose", "--list", "-l",
               "--show-current", "--contains", "--merged", "--no-merged", "--points-at",
               "--format", "--sort", "--column", "--no-column", "--color", "--no-color"}
    listing_prefixes = ("--format=", "--sort=", "--contains=", "--merged=", "--no-merged=",
                        "--color=", "--points-at=")
    list_selectors = ("--list", "-l", "--contains", "--merged", "--no-merged", "--points-at")
    mutating = {"-d", "-D", "-m", "-M", "-c", "-C", "-f", "--delete", "--move", "--copy", "--force",
                "--set-upstream-to", "-u", "--unset-upstream"}

    def mutates(a: str) -> bool:
        if a in mutating or a.startswith("--set-upstream-to="):
            return True
        return a.startswith("-") and not a.startswith("--") and any(c in "dDmMcCfu" for c in a[1:])

    if any(mutates(a) for a in args):
        return True
    if any(a in list_selectors or a.startswith(tuple(x + "=" for x in list_selectors)) for a in args):
        return False  # a listing option takes patterns or commits, not new branch names
    return any(a not in listing and not a.startswith(listing_prefixes) for a in args)


def _short_flags(arg: str) -> str:
    """The letters of a short-flag cluster (-fd -> 'fd'); '' for anything else."""
    return arg[1:] if arg.startswith("-") and not arg.startswith("--") else ""


def _scratch_only(args: list[str]) -> bool:
    names = [a for a in args if not a.startswith("-")]
    return bool(names) and all(n.startswith("scratch/") for n in names)


def _long_opt(arg: str, name: str) -> bool:
    """True when `arg` is the long option `name`, or an abbreviation of it (git accepts --forc)."""
    head = arg.split("=", 1)[0]
    return head.startswith("--") and len(head) >= 3 and name.startswith(head)


def _has_long(args: list[str], *names: str) -> bool:
    return any(_long_opt(a, n) for a in args for n in names)


def _branch_delete(args: list[str]) -> bool:
    return _has_long(args, "--delete") or any(set("dD") & set(_short_flags(a)) for a in args)


def _branch_rewrite(args: list[str]) -> bool:
    """git branch that forces, moves or copies a branch (it can overwrite main)."""
    return _has_long(args, "--force", "--move", "--copy") or any(
        set("fmMcC") & set(_short_flags(a)) for a in args)


def _branch_destructive(args: list[str]) -> bool:
    return _branch_delete(args) or _branch_rewrite(args)


def _pull_rebase(args: list[str]) -> bool:
    """git pull that rebases: it rewrites local commits like git rebase does."""
    for a in args:
        if _long_opt(a, "--rebase"):
            if a.split("=", 1)[-1] not in ("false", "no", "off", "0") or "=" not in a:
                return True
        elif "r" in _short_flags(a):
            return True
    return False


def _force_create(args: list[str], letter: str) -> bool:
    return any(a.split("=", 1)[0] != "--force" and _long_opt(a, "--force-create")
               or letter in _short_flags(a) for a in args)


def _forced_checkout(args: list[str]) -> bool:
    """checkout -B (also clustered or attached: -fB, -Bmain): reset a branch to another commit."""
    return _force_create(args, "B")


def _forced_switch(args: list[str]) -> bool:
    """switch -C (also -fC, -Cmain) and --force-create."""
    return _force_create(args, "C")


def _new_branch_checkout(args: list[str]) -> bool:
    return any(_long_opt(a, "--orphan") or set("bB") & set(_short_flags(a)) for a in args)


# Git operations each role leaves to the orchestrator: subcommand -> test on
# its arguments (None = always forbidden). Read-only subcommands (log, diff,
# show, status, merge-base, rev-parse ...) are never listed.
GIT_FORBIDDEN = {
    "implementer": {
        "rebase": None, "reset": lambda a: _has_long(a, "--hard"), "branch": _branch_destructive,
        "worktree": lambda a: bool(a) and a[0] == "remove",
        "merge": lambda a: not _merge_resolution(a), "pull": _pull_rebase, "update-ref": None,
        "checkout": _forced_checkout, "switch": _forced_switch,
    },
    "platform-engineer": {
        "rebase": None, "reset": lambda a: _has_long(a, "--hard"),
        "branch": lambda a: _branch_rewrite(a) or (_branch_delete(a) and not _scratch_only(a)),
        "merge": lambda a: not _merge_resolution(a), "pull": _pull_rebase, "update-ref": None,
        "checkout": _forced_checkout, "switch": _forced_switch,
    },
    "planner": {
        "rebase": None, "reset": lambda a: _has_long(a, "--hard"), "merge": None, "tag": None,
        "pull": None, "branch": _branch_change, "switch": None, "checkout": _new_branch_checkout,
        "worktree": lambda a: not (a and (a[0] == "list" or (a[0] == "add"
                                                             and any(x.startswith("spike/") for x in a)))),
        "update-ref": None,
    },
    "reviewer": {
        "commit": None, "merge": None, "rebase": None, "reset": None, "switch": None, "pull": None,
        "checkout": _new_branch_checkout, "branch": _branch_change, "stash": None, "tag": None,
        "update-ref": None, "cherry-pick": None, "revert": None,
    },
    "spec-critic": {
        "commit": None, "merge": None, "rebase": None, "reset": None, "switch": None, "pull": None,
        "checkout": None, "branch": _branch_change, "stash": None, "tag": None, "update-ref": None,
    },
    "product": {
        "merge": None, "rebase": None, "reset": None, "switch": None, "checkout": None, "pull": None,
        "branch": _branch_change, "tag": None, "update-ref": None,
    },
    "integrator": {
        "commit": None, "rebase": None, "reset": None, "switch": None, "checkout": None,
        "pull": _pull_rebase, "branch": _branch_change, "tag": None, "stash": None, "update-ref": None,
        "cherry-pick": None, "revert": None,
    },
}

ORCHESTRATOR_FILES = ["docs/work/**/tasks.yaml", "docs/work/**/log.md", "docs/work/**/reviews/**",
                      "docs/work/**/gates/**", "docs/work/**/exceptions.md", "docs/work/**/recovery/**",
                      "docs/work/**/questions/**", "docs/agents/**", ".agentic-kit/**"]
KIT_FILES = [".claude/**", ".agents/**", ".codex/**", ".agentic-kit/**", "CLAUDE.md", "AGENTS.md"]
ENVIRONMENT_FILES = ["ENVIRONMENT.md", "Makefile", "makefile", "*.mk", "compose*.yml", "compose*.yaml",
                     "docker-compose*.yml", "docker-compose*.yaml", "Dockerfile*", "**/Dockerfile*",
                     "Containerfile*", ".github/**", ".gitlab-ci.yml", ".env.example"]

# A role is limited either by "allow" (only these paths) or by "deny".
ROLE_POLICY = {
    "reviewer": {"allow": []},
    "spec-critic": {"allow": []},
    "integrator": {"allow": []},
    "product": {"allow": ["docs/work/**/prd.md", "docs/work/**/research/**"]},
    "product-designer": {"allow": ["docs/work/*/design/index.html", "docs/work/*/design/README.md"]},
    "planner": {"allow": ["docs/work/**/brief.md", "docs/work/**/tasks.yaml", "docs/work/**/spikes/**",
                          "docs/adr/**"], "spike_branches": True},
    "platform-engineer": {"deny": ["docs/work/**", "docs/adr/**", "docs/agents/**", *KIT_FILES],
                          "except": ["docs/work/**/release.md"]},
    "implementer": {"deny": ["docs/work/**", "docs/adr/**", "docs/agents/**", *KIT_FILES,
                             *ENVIRONMENT_FILES]},
}
WRITE_TOOLS = {"Edit", "Write", "MultiEdit", "NotebookEdit"}


def match(rel: str, patterns: list[str]) -> bool:
    """Gitignore-like matching.

    '**' spans directories; a pattern without '/' (other than a trailing one)
    matches a file or directory name at any depth; a trailing '/' means the
    directory and everything under it.
    """
    parts = rel.split("/")
    for pat in patterns:
        pat = pat.strip()
        if not pat:
            continue
        dir_only = pat.endswith("/")
        body = pat.rstrip("/")
        if "/" not in body:
            names = parts[:-1] if dir_only else parts
            if any(fnmatch.fnmatchcase(name, body) for name in names):
                return True
            continue
        if dir_only:
            body += "/**"
        regex = re.escape(body.lstrip("/")).replace(r"\*\*/", "(?:.*/)?").replace(r"\*\*", ".*")
        regex = regex.replace(r"\*", "[^/]*").replace(r"\?", "[^/]")
        if re.fullmatch(regex, rel) or re.fullmatch(regex + "/.*", rel):
            return True
    return False


def repo_of(path: Path) -> Path | None:
    for parent in (path, *path.parents):
        if (parent / ".git").exists():
            return parent
    return None


def branch_of(repo: Path) -> str:
    try:
        out = subprocess.run(["git", "-C", str(repo), "symbolic-ref", "--short", "-q", "HEAD"],
                             capture_output=True, text=True, timeout=5)
        return out.stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def main_checkout(repo: Path) -> Path | None:
    """The main checkout of a repository, also when `repo` is a linked worktree."""
    try:
        out = subprocess.run(["git", "-C", str(repo), "rev-parse", "--git-common-dir"],
                             capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    common = out.stdout.strip()
    if out.returncode != 0 or not common:
        return None
    path = Path(common)
    if not path.is_absolute():
        path = repo / path
    return path.resolve().parent


def protected_patterns(repo: Path) -> list[str]:
    """Patterns from the checkout itself, its main checkout and the project dir.

    Task agents work in linked worktrees, which may not contain the list (or
    an old copy of it); the main checkout's list is the one the user edits.
    """
    sources = [repo, main_checkout(repo)]
    if os.environ.get("CLAUDE_PROJECT_DIR"):
        sources.append(Path(os.environ["CLAUDE_PROJECT_DIR"]))
    patterns: list[str] = []
    seen = set()
    for root in sources:
        if root is None:
            continue
        listing = (root / ".agentic-kit" / "protected-paths")
        try:
            key = listing.resolve()
            if key in seen:
                continue
            seen.add(key)
            lines = listing.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        patterns += [ln.strip() for ln in lines if ln.strip() and not ln.lstrip().startswith("#")]
    return patterns


def deny(reason: str) -> int:
    print(reason, file=sys.stderr)
    return 2


def ask(reason: str) -> int:
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse",
                                             "permissionDecision": "ask",
                                             "permissionDecisionReason": reason}}))
    return 0


def _heredoc_markers(line: str, stack: list[str]) -> list[str]:
    """Here-document terminators started on this line, in unquoted code.

    `stack` holds the open contexts and is updated: a quote (' or "), '$('
    (a substitution, unquoted again until its ')'), '((' (arithmetic, where
    << shifts bits) or '(' (a subshell). It carries over to the next line.
    A comment and a here-string (<<<) start no here-document.
    """
    markers, i = [], 0
    while i < len(line):
        ch, top = line[i], (stack[-1] if stack else "")
        if top == "'":
            if ch == "'":
                stack.pop()
        elif top == '"':
            if ch == "\\":
                i += 1
            elif ch == '"':
                stack.pop()
            elif line.startswith("$((", i):
                stack.append("((")
                i += 2
            elif line.startswith("$(", i):
                stack.append("$(")
                i += 1
        elif top == "((":
            if line.startswith("))", i):
                stack.pop()
                i += 1
            elif ch == "(":
                stack.append("(")
        elif ch == "\\":
            i += 1
        elif ch in "'\"":
            stack.append(ch)
        elif ch == "#" and (i == 0 or line[i - 1] in " \t;&|()"):
            break
        elif line.startswith("$((", i):
            stack.append("((")
            i += 2
        elif line.startswith("$(", i):
            stack.append("$(")
            i += 1
        elif ch == "(":
            stack.append("(")
        elif ch == ")":
            if top in ("$(", "("):
                stack.pop()
        elif line.startswith("<<<", i):
            i += 2
        elif line.startswith("<<", i):
            m = re.match(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1", line[i:])
            if m:
                markers.append(m.group(2))
                i += m.end() - 1
        i += 1
    return markers


def split_heredocs(command: str) -> tuple[str, list[tuple[str, str]]]:
    """Drop here-document bodies (data, such as a commit message) from a command.

    Returns the remaining text and, for each body, (the line that starts it,
    the body), so the caller can check a body that a shell receives. A marker
    inside quotes, or with no terminating line later, strips nothing, so it
    cannot hide the lines after it.
    """
    lines = command.split("\n")
    out, bodies, stack, i = [], [], [], 0
    while i < len(lines):
        line = lines[i]
        out.append(line)
        markers = _heredoc_markers(line, stack)
        i += 1
        if markers and any(later.strip() == markers[0] for later in lines[i:]):
            j = i
            while lines[j].strip() != markers[0]:
                j += 1
            bodies.append((line, "\n".join(lines[i:j])))
            i = j + 1
    return "\n".join(out), bodies


def _close_paren(text: str, start: int) -> int:
    """Index of the ')' that closes a '$(' whose content starts at `start` (or len(text))."""
    depth, i, single, double = 1, start, False, False
    while i < len(text):
        ch = text[i]
        if ch == "\\" and not single:
            i += 2
            continue
        if single:
            single = ch != "'"
        elif ch == "'" and not double:
            single = True
        elif ch == '"':
            double = not double
        elif not double and ch == "(":
            depth += 1
        elif not double and ch == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return len(text)


def substitutions(text: str) -> list[str]:
    """Contents of $(...) and `...` outside single quotes (also inside double quotes)."""
    found, i, single, double = [], 0, False, False
    while i < len(text):
        ch = text[i]
        if ch == "\\" and not single:
            i += 2
            continue
        if single:
            single = ch != "'"
        elif ch == "'" and not double:
            single = True
        elif ch == '"':
            double = not double
        elif ch == "$" and text.startswith("$(", i):
            end = _close_paren(text, i + 2)
            found.append(text[i + 2:end])
            i = end + 1
            continue
        elif ch == "`":
            j = i + 1
            while j < len(text) and text[j] != "`":
                j += 2 if text[j] == "\\" else 1
            found.append(text[i + 1:j])
            i = j + 1
            continue
        i += 1
    return found


def _words(text: str) -> list[list[str]]:
    """Split shell text into simple commands, each a list of words (no recursion)."""
    text = re.sub(r"\\\n", " ", text)  # line continuation is not a separator
    try:
        lexer = shlex.shlex(text.replace("\n", " ; "), posix=True, punctuation_chars=";&|()<>")
        lexer.whitespace_split = True
        lexer.commenters = ""
        tokens = list(lexer)
    except ValueError:
        # unbalanced quotes: fall back to plain words per simple command
        tokens = []
        for part in re.split(r"[;&|\n]", text):
            tokens += part.split() + [";"]
    result, current = [], []
    for tok in tokens:
        if tok and all(ch in ";&|()<>" for ch in tok):
            if current:
                result.append(current)
            current = []
        elif tok.startswith("$") and tok.endswith("$"):
            continue
        else:
            current.append(tok.lstrip("$") if tok.startswith("$(") else tok)
    if current:
        result.append(current)
    return result


def segments(command: str) -> list[list[str]]:
    """Split a shell command into simple commands, each a list of words."""
    text, bodies = split_heredocs(command)
    expanded = []
    for words in _words(text):
        expanded.append(words)
        prog, args = program_and_args(words)
        if prog in SHELLS:
            # sh -c "...", bash -lc "...": check the inner command too
            for i, arg in enumerate(args):
                if arg.startswith("-") and not arg.startswith("--") and "c" in arg[1:]:
                    if i + 1 < len(args):
                        expanded += segments(args[i + 1])
                    break
        elif prog == "eval" and args:
            expanded += segments(" ".join(args))
    for line, body in bodies:
        # a shell reading the here-document runs its body
        if any(program_and_args(w)[0] in SHELLS for w in _words(line)):
            expanded += segments(body)
    for inner in substitutions(text):
        expanded += segments(inner)
    return expanded


def program_and_args(words: list[str]) -> tuple[str, list[str]]:
    i = 0
    while i < len(words):
        word = words[i]
        base = os.path.basename(word)
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", word) or word in RESERVED:
            i += 1
        elif base in WRAPPERS:
            i += 1
            while i < len(words) and words[i].startswith("-") and words[i] != "-":
                opt = words[i]
                i += 2 if opt in WRAPPER_VALUE_OPTS.get(base, ()) else 1
            if base == "timeout" and i < len(words):
                i += 1  # the duration
        else:
            break
    if i >= len(words):
        return "", []
    return os.path.basename(words[i]), words[i + 1:]


def git_subcommand(args: list[str]) -> tuple[str, list[str]]:
    i = 0
    while i < len(args) and args[i].startswith("-"):
        i += 2 if args[i] in GIT_OPTS_WITH_VALUE else 1
    if i >= len(args):
        return "", []
    return args[i], args[i + 1:]


def positional(args: list[str], value_opts: set[str] | frozenset = frozenset()) -> list[str]:
    """Arguments that are not options, nor the values of the options in `value_opts`."""
    found, skip = [], False
    for a in args:
        if skip:
            skip = False
        elif a.startswith("-"):
            skip = a in value_opts
        else:
            found.append(a)
    return found


def _gh_api_outward(args: list[str]) -> str:
    """Why a `gh api` call (arguments after 'api') is outward, or ''."""
    method, writes = "", False
    for i, a in enumerate(args):
        if a in ("-X", "--method") and i + 1 < len(args):
            method = args[i + 1].upper()
        elif a.startswith("--method="):
            method = a.split("=", 1)[1].upper()
        elif a.startswith("-X") and len(a) > 2 and not a.startswith("--"):
            method = a[2:].upper()
        elif a in ("-f", "-F", "--field", "--raw-field", "--input") or a.startswith(
                ("--field=", "--raw-field=", "--input=")):
            writes = True  # fields make gh send a POST unless a method is given
    changes = (method != "GET") if method else writes
    paths = positional(args, GH_API_VALUE_OPTS)
    if "graphql" in paths and ("--input" in args or any("mutation" in a.lower() for a in args)):
        return "changing GitHub through GraphQL"
    for path in paths:
        path = path.split("?", 1)[0].rstrip("/")
        if changes and (path.endswith("/merge") or "/merges" in path):
            return "merging through the API"
        if changes and ("/releases" in path or "/git/refs" in path):
            return "changing releases or refs through the API"
    return ""


def _outward_reason(prog: str, sub_args: list[str]) -> str:
    """Why this command is outward or irreversible, or ''."""
    words_after = positional(sub_args, PROGRAM_VALUE_OPTS.get(prog, frozenset()))
    if prog == "gh" and words_after[:1] == ["api"]:
        return _gh_api_outward(sub_args[sub_args.index("api") + 1:])
    for program, verbs, what in OUTWARD:
        if prog != program:
            continue
        hit = (all(v in words_after for v in verbs) if program in VERB_ANYWHERE
               else words_after[:len(verbs)] == verbs)
        if hit:
            return what
    return ""


CONTROL_SCRIPTS = {"pod.py", "taskgit.py"}
FACTORY_READERS = {"cat", "ls", "head", "tail", "grep", "rg", "wc", "less", "more", "stat", "diff", "sort"}


def control_script(prog: str, args: list[str]) -> tuple[str, list[str]] | None:
    """('pod.py', its arguments) when this command runs the orchestrator's tools."""
    if prog in CONTROL_SCRIPTS:
        return prog, args
    if re.fullmatch(r"python[\d.]*", prog):
        pos = positional(args)
        if pos and os.path.basename(pos[0]) in CONTROL_SCRIPTS:
            return os.path.basename(pos[0]), args[args.index(pos[0]) + 1:]
    return None


def factory_of(path: Path) -> Path | None:
    """The ticket factory directory that holds this path, found by its shape."""
    for parent in path.parents:
        if (parent / "tickets" / "todo").is_dir() and (parent / "tickets" / "doing").is_dir():
            return parent
    return None


def touches_factory(words: list[str]) -> bool:
    for word in words:
        if "/" not in word or word.startswith("-"):
            continue
        try:
            if factory_of(Path(os.path.expanduser(word)).resolve()):
                return True
        except (OSError, RuntimeError):
            continue
    return False


def _git_alias_reason(sub: str, args: list[str], rest: list[str]) -> str:
    """Why a git call defines or uses an alias (which can hide any command), or ''."""
    i = 0
    while i < len(args) and args[i].startswith("-"):
        opt = args[i]
        if opt in ("-c", "--config-env") and i + 1 < len(args) and args[i + 1].lower().startswith("alias."):
            return "running a command through a git alias"
        if opt.lower().startswith(("--config-env=alias.", "-calias.")):
            return "running a command through a git alias"
        i += 2 if opt in GIT_OPTS_WITH_VALUE else 1
    if sub == "config" and any(a.lower().startswith("alias.") for a in rest):
        return "defining a git alias (it can hide any command)"
    return ""


def check_bash(command: str, agent: str | None) -> int:
    for words in segments(command):
        prog, args = program_and_args(words)
        if not prog:
            continue
        script = control_script(prog, args)
        if script:
            name, rest = script
            if agent:
                return deny(f"agentic-kit guard: {name} is the orchestrator's control plane (tickets, "
                            "merges, state). Subagents never run it; say what you need in your return.")
            if name == "pod.py" and "merge" in rest and "--approve-risk" in rest:
                return ask("agentic-kit guard: merging with --approve-risk skips the security gate. "
                           "Only the user can approve it.")
            if name == "pod.py" and ("decide" in rest or "approve-spec" in rest):
                return ask("agentic-kit guard: this records the user's own decision or approval. "
                           "Only the user can give it.")
        # runtests.py only reads the ticket; a redirect would still write
        reads_only = re.fullmatch(r"python[\d.]*", prog) and positional(args) \
            and os.path.basename(positional(args)[0]) == "runtests.py" and not any(">" in w for w in words)
        if agent and prog not in FACTORY_READERS and not reads_only and touches_factory(words):
            return deny("agentic-kit guard: the ticket factory belongs to the orchestrator. Subagents "
                        "may read a ticket (cat, grep) but never change it.")
        sub_args = args
        if prog == "git":
            sub, rest = git_subcommand(args)
            sub_args = [sub, *rest] if sub else []
        what = _git_alias_reason(sub, args, sub_args[1:]) if prog == "git" and sub else ""
        what = what or _outward_reason(prog, sub_args)
        if what:
            reason = (f"agentic-kit guard: {what} needs the user's explicit approval. "
                      "Leave it to the user.")
            return deny(reason + " Subagents never do this; report it instead.") if agent else ask(reason)
        if prog == "git" and sub_args:
            rule = GIT_FORBIDDEN.get(agent or "", {})
            sub, rest = sub_args[0], sub_args[1:]
            if sub in rule and (rule[sub] is None or rule[sub](rest)):
                return deny(f"agentic-kit guard: the {agent} role does not run 'git {sub}' this way; "
                            "the orchestrator owns it. Say what you need in your return instead.")
    return 0


def check_write(file_path: str, agent: str | None) -> int:
    path = Path(file_path)
    if agent:
        factory = factory_of(path.resolve())
        if factory is not None:
            rel = path.resolve().relative_to(factory).as_posix()
            if (factory / "controller").is_dir():
                # factory profile: the planner proposes, the controller writes tickets
                if agent == "planner" and match(rel, ["proposals/*.md"]):
                    return 0
                return deny(f"agentic-kit guard: {rel} belongs to the controller. Only the planner writes "
                            "here, and only proposals/<ID>.md.")
            if agent in ("product", "planner") and match(rel, ["tickets/todo/*.md"]):
                return 0
            return deny(f"agentic-kit guard: {rel} is in the ticket factory, which belongs to the "
                        "orchestrator. Only the product and planner roles add new tickets (tickets/todo/).")
    repo = repo_of(path.parent if not path.is_dir() else path)
    if repo is None:
        return 0
    try:
        rel = path.resolve().relative_to(repo.resolve()).as_posix()
    except ValueError:
        return 0
    if agent and match(rel, protected_patterns(repo)):
        return deny(f"agentic-kit guard: {rel} is protected (.agentic-kit/protected-paths), for "
                    "example an approved acceptance test. Do not change it: return QUESTION with "
                    "what the test asserts, why it fails, and your options.")
    policy = ROLE_POLICY.get(agent or "")
    if policy is None:
        return 0
    if policy.get("spike_branches") and branch_of(repo).startswith("spike/"):
        if match(rel, KIT_FILES) or match(rel, ORCHESTRATOR_FILES):
            return deny(f"agentic-kit guard: {rel} belongs to the orchestrator or the kit; spike "
                        "branches do not change that.")
        return 0
    if "allow" in policy:
        if match(rel, policy["allow"]):
            return 0
        return deny(f"agentic-kit guard: the {agent} role may not write {rel}. "
                    "See 'You may write' in your agent file.")
    if match(rel, policy.get("deny", [])) and not match(rel, policy.get("except", [])):
        if match(rel, ORCHESTRATOR_FILES):
            owner = "the orchestrator"
        elif match(rel, ENVIRONMENT_FILES):
            owner = "the platform-engineer"
        else:
            owner = "another role"
        return deny(f"agentic-kit guard: {rel} belongs to {owner}, not the {agent} role. "
                    "Request the change in your return instead.")
    return 0


def main() -> int:
    try:
        data = json.load(sys.stdin)
    except (ValueError, OSError):
        return 0  # never block on malformed input; the guard is a safety net
    if not isinstance(data, dict):
        return 0
    agent = data.get("agent_type") or None
    try:
        return decide(data, agent)
    except Exception as exc:  # an uncaught error would exit 1, which allows the call
        if agent:
            return deny(f"agentic-kit guard: could not check this call ({type(exc).__name__}). "
                        "Retry with a plain path or a simpler command.")
        return 0


def decide(data: dict, agent: str | None) -> int:
    tool = data.get("tool_name", "")
    tool_input = data.get("tool_input")
    if not isinstance(tool_input, dict):
        return 0
    if tool == "Bash":
        return check_bash(str(tool_input.get("command", "")), agent)
    if tool in WRITE_TOOLS:
        target = tool_input.get("file_path") or tool_input.get("notebook_path")
        if target:
            return check_write(str(target), agent)
    return 0


if __name__ == "__main__":
    sys.exit(main())
