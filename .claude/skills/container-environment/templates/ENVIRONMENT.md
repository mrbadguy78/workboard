# Environment

Container engine: <Docker | Podman | colima> (compose files are engine-neutral)

## Languages
| Path | Language and version | Language skill |
|---|---|---|
| `src/`, `tests/` | <e.g. PHP 8.x> | `lang-php` |

## Commands

All commands run inside containers. Exit code 0 means pass. Mandatory
targets fail until implemented.

| Command | Purpose | Mandatory |
|---|---|---|
| `make setup` | Build images, install dependencies | yes |
| `make up` / `make down` | Start / stop app and services for this slot | yes |
| `make test` | Unit and integration tests | yes |
| `make acceptance` | Acceptance scenarios | yes |
| `make lint` | Format check and linters (read-only) | yes |
| `make fix` | Apply formatter and safe automatic fixes (writes) | no |
| `make analyse` | Static analysis, types, architecture rules | yes |
| `make security` | SAST, dependency audit, secret scan, image scan | yes |
| `make check` | lint + analyse + test + acceptance + security | yes |
| `make smoke` | Exercise the running app's main user paths after `make up` | yes (services, CLIs, UIs) |
| `make mutate` | Mutation testing on changed code | no |
| `make slot NAME=<task>` | Write `.env.local` for an isolated worktree slot | yes |
| `make port SERVICE=<s> PORT=<p>` | Show the host port the engine assigned | no |

## Tools behind the commands
| Command | Tools and pinned versions |
|---|---|
| lint | |
| analyse | |
| test / acceptance | |
| security | |
| mutate | |

## Services
| Service | Image (pinned) | Container port | Purpose |
|---|---|---|---|

## Proof
| Check | Clean run | Detects planted failure | Date |
|---|---|---|---|
| test | | | |
| acceptance | | | |
| lint | | | |
| analyse | | | |
| security (SAST) | | | |
| security (secrets) | | | |
| smoke (app stopped) | | | |
| two slots in parallel | | n/a | |

## Secrets
- Local: <how test secrets are provided; never real ones>
- CI: <which secrets the user must configure>
