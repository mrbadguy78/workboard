---
name: container-environment
description: "The container-based command contract every agent uses to build, test, check, scan and run a project: ENVIRONMENT.md with a fixed set of commands that fail until truly implemented, pinned images shared by local runs and CI, per-worktree isolation (compose project, database, engine-assigned ports) for parallel tasks, and safety rules for running agents and containers. Use when setting up or changing a project's environment, Dockerfiles, compose files or CI, when tests need services, when running tasks in parallel, or when the Platform Engineer agent runs. Also read by any agent that needs to know which commands to run."
---

# Container environment (the command contract)

## The contract

Every project has an `ENVIRONMENT.md` at its root (template:
[templates/ENVIRONMENT.md](templates/ENVIRONMENT.md)) defining these
commands, usually as Makefile targets ([templates/Makefile](templates/Makefile)
is the starting point):

| Command | Does | Mandatory | Must be |
|---|---|---|---|
| `setup` | Build images, install dependencies | yes | Idempotent |
| `up` / `down` | Start / stop the app and services for this slot | yes | `down` removes this slot's containers and volumes |
| `test` | Unit and integration tests | yes | Deterministic |
| `acceptance` | Acceptance scenarios | yes | Deterministic |
| `lint` | Format check, linters | yes | Read-only (`fix` writes) |
| `analyse` | Static analysis, types, architecture rules | yes | Read-only |
| `security` | SAST, dependency audit, secret scan, image scan if applicable | yes | Read-only |
| `check` | `lint` + `analyse` + `test` + `acceptance` + `security` | yes | The task-done gate |
| `smoke` | Exercise the running app (after `up`): the main user paths through its real interface (HTTP, CLI, UI driver), printing what it observed | yes for anything that runs as a service, CLI or UI; omit for a pure library | Read-only for source; uses this slot only |
| `mutate` | Mutation testing on changed code | no | Read-only for source |
| `slot NAME=…` | Isolate this worktree's runtime (any case; normalised to a valid compose project name) | yes | See below |

Rules:
- **Agents build, test, analyse and run the project only through these
  commands.** If one is missing or broken, the task is `BLOCKED` for the
  Platform Engineer; agents do not improvise replacements. Reading and
  searching the repository, and the Git operations a role owns, are not
  restricted by this contract.
- **Unimplemented means failing.** The template's mandatory targets exit
  with an error until replaced. Never replace a target with a command
  that always succeeds, and never let an empty test run count as a pass
  (configure the runner to fail when it finds no tests).
- Commands run inside containers, so local runs, agents and CI use the
  same toolchain; CI calls the same targets.
- Exit code 0 means pass. Output ends with a short summary an agent can
  read.
- A project with several languages lists the language and language skill
  per path in `ENVIRONMENT.md`, and each mandatory target covers all of
  them.
- **Never invent a verification command.** Use the commands in
  `ENVIRONMENT.md` and the task's `verification`. If proving a behaviour
  needs a command that does not exist, the task is `BLOCKED` for the
  Platform Engineer to add it.

## Proof at runtime

A passing build and green unit tests do not prove that a user can do the
thing the criterion describes. For a criterion with behaviour visible at
runtime, the evidence is the running app: an acceptance test that drives
it through its real interface, or `make up` then `make smoke` (or the
task's runtime verification) with the observed output. Report what you
observed, not what you expected; anything you could not observe is a
hypothesis and says so.

## Proving the environment (Platform Engineer, before handing over)

1. On a clean checkout: `setup`, `up`, `check`, `down` pass on the
   unchanged project.
2. **Each mandatory check detects a failure** (`smoke` included, where
   the project has it: stop the app and show `smoke` fails). On a scratch
   branch named `scratch/<anything>`, introduce one representative failure
   per check and show the target exits non-zero, then switch back and
   delete the scratch branch (`git branch -D scratch/<anything>`):
   - `test` / `acceptance`: a failing assertion;
   - `lint`: a formatting violation;
   - `analyse`: a type error or a forbidden dependency between layers;
   - `security`: an insecure pattern the SAST rules catch, and a
     secret-shaped string for the secret scanner (a fake value).
   Record the results in `ENVIRONMENT.md` under "Proof".
3. Two slots run `check` at the same time without interfering.

For a deployable service, when setting up or changing its config, images,
processes, backing services or logs, consult
[Twelve-Factor](../software-architecture/references/twelve-factor.md). Apply it
selectively; project constraints and existing conventions come first.

## Images and dependencies

- Pin base images by version, ideally by digest; pin tool versions;
  commit lock files.
- Minimal base, non-root user, no secrets in images.
- Lint Dockerfiles and scan images in `security` when the project ships
  images.

## Parallel tasks: isolate the runtime, not only the files

In the factory flow the controller never runs `make` in a worktree or
snapshot: only the isolated worker starts and stops its environment.


- a unique `COMPOSE_PROJECT_NAME`, so containers, networks and volumes
  don't collide;
- a unique database name, and any cache prefix the project needs.

`.env.local` must be listed in `.gitignore`; it is per-worktree and never
committed.

Ports: publish only the container port in compose files (for example
`ports: ["8080"]`) so the engine assigns a free host port; find it with
`make port SERVICE=app PORT=8080`. Better still, run tests inside the
compose network and publish nothing. Never hard-code host ports that two
slots would share.

Start only the services a task needs. Begin with at most two concurrent
slots (`max_parallel` in `tasks.yaml`) and raise it only after measuring
memory and CPU on the machine.

## Safety rules (agents and containers)

- **Never mount the host container-engine socket** into a container an
  agent controls, and never run agent containers privileged or on the
  host network. Either is equivalent to root on the host.
- Do not mount home-directory credentials (SSH keys, cloud credentials,
  registry tokens) into containers.
- No production credentials or data in any environment agents use.
- Run containers as a non-root user; restrict outbound network access
  where the tooling allows.
- If agents run unattended, run them inside a sandbox (a VM, a microVM
  sandbox, or a dev container with an egress firewall). A dev container
  with any of the mounts above is not a sandbox.
- No push, deploy, registry publish or infrastructure change without the
  user's explicit approval.

## Setting up a project (Platform Engineer)

1. Read the approved design's environment needs and the language skill(s).
2. Write the container files, Makefile targets, `ENVIRONMENT.md` and CI
   that calls the same targets.
3. Prove it (section above).
4. Commit on the feature branch so task worktrees can see it.
5. Hand back what was created, the proof results, and anything the user
   must provide (for example a CI secret).
