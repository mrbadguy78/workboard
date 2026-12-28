# Starting point for the command contract. Requires Docker Compose v2
# (`docker compose`) or a compatible engine; override with
# COMPOSE="podman compose".
#
# Add `.env.local` to .gitignore: `make slot` writes it per worktree.
#
# Every mandatory target FAILS until the Platform Engineer replaces it
# with a real command. Never replace a target with a command that always
# succeeds.

-include .env.local
export

COMPOSE ?= docker compose
RUN     := $(COMPOSE) run --rm app

.PHONY: setup up down test acceptance lint fix analyse security check smoke mutate slot port

define not_configured
	@echo "make $@: not configured. The Platform Engineer must implement it (see ENVIRONMENT.md)." >&2
	@exit 1
endef

setup:      ## Build images and install dependencies
	$(not_configured)

up:         ## Start app and services for this slot
	$(COMPOSE) up -d --wait

down:       ## Stop this slot and remove its containers and volumes
	$(COMPOSE) down --volumes --remove-orphans

test:       ## Unit and integration tests (mandatory)
	$(not_configured)

acceptance: ## Acceptance scenarios (mandatory)
	$(not_configured)

lint:       ## Format check and linters, read-only (mandatory)
	$(not_configured)

fix:        ## Apply formatter and safe fixes (writes)
	$(not_configured)

analyse:    ## Static analysis, types, architecture rules (mandatory)
	$(not_configured)

security:   ## SAST, dependency audit, secret scan, image scan (mandatory)
	$(not_configured)

check: lint analyse test acceptance security ## The task-done gate

smoke:      ## Exercise the running app's main paths after 'up' (services, CLIs, UIs)
	$(not_configured)

mutate:     ## Mutation testing on changed code (optional)
	$(not_configured)

slot:       ## Isolate this worktree: make slot NAME=T1 (any case; normalised)
	@test -n "$(NAME)" || { echo "NAME is required, e.g. make slot NAME=T1" >&2; exit 1; }
	@raw="$$(basename "$$(pwd)")-$(NAME)"; \
	project="$$(printf '%s' "$$raw" | tr 'A-Z' 'a-z' | sed -e 's/[^a-z0-9_-]/-/g' -e 's/^[^a-z0-9]*//')"; \
	db="app_$$(printf '%s' "$(NAME)" | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9_]/_/g')"; \
	test -n "$$project" || { echo "cannot derive a project name from $$raw" >&2; exit 1; }; \
	printf 'COMPOSE_PROJECT_NAME=%s\nDB_NAME=%s\n' "$$project" "$$db" > .env.local; \
	cat .env.local

port:       ## Host port the engine assigned: make port SERVICE=app PORT=8080
	@$(COMPOSE) port $(SERVICE) $(PORT)
