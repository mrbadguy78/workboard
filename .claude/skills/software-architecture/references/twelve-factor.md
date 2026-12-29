# Twelve-Factor, applied selectively

A summary, in our words, of the methodology at <https://12factor.net/>.
It is for deployable services. Libraries, one-off scripts and local tools may
need none of it. Project constraints and existing conventions come first.

1. **Codebase**: keep each app in one version-controlled codebase and deploy it from there to every environment.
2. **Dependencies**: declare every dependency and isolate it; do not rely on what a machine happens to have.
3. **Config**: read what differs between deploys, secrets included, from the environment, not from the code.
4. **Backing services**: treat databases, queues and caches as attached resources that config can swap.
5. **Build, release, run**: build once, combine the build with config into an identified release, and do not patch it while it runs.
6. **Processes**: keep processes stateless; put anything that must survive in a backing service.
7. **Port binding**: let the service listen on a port itself instead of depending on a server injected at runtime.
8. **Concurrency**: scale out by running more processes, split by type of work.
9. **Disposability**: start fast, shut down gracefully and survive being killed mid-work.
10. **Dev/prod parity**: keep the tools, services and release timing of development close to production.
11. **Logs**: write logs as an event stream to standard output; let the platform collect and store them.
12. **Admin processes**: run migrations and maintenance as one-off processes using the same release and config.

## Who applies it

- **Planner and Platform Engineer**: consider the factors that bear on the
  system decision at hand.
- **Implementer**: apply only what the ticket touches.
- **Reviewer**: stay within the green PR diff and the existing blocking rules.
  A preference for a factor alone never blocks a PR.
