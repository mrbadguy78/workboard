---
name: security
description: "Mandatory application security for the agentic workflow: threat modelling in planning, a per-diff checklist based on the OWASP Top 10 and OWASP ASVS, a deeper review when a change touches authentication, authorisation, input handling, queries, files, crypto, secrets, deserialisation or dependencies, and how scanners are run and their findings handled. Use when planning a feature, implementing or reviewing any change, adding a dependency, handling user input or secrets, or when the user mentions security, OWASP, vulnerabilities, or threat models. Defensive only."
---

# Security (always on)

Security is a gate in every stage, not an optional pass. This skill is
language-agnostic; the language skill names the scanners and the
language-specific pitfalls.

References:
- [references/checklist.md](references/checklist.md): the per-diff
  checklist and the deep-review checklists.
- [references/threat-model.md](references/threat-model.md): the threat
  model method for stage 2.

Standards to cite in findings: OWASP Top 10 (risk categories) and OWASP
ASVS (verifiable requirements). Name the category or requirement area,
not a requirement number you have not checked.

## In each stage

- **Spec**: security-relevant behaviour is written as acceptance criteria
  (who may do what; what must never be exposed or logged).
- **Plan**: a threat model for the feature, kept short and specific
  (reference file). Each threat gets a mitigation and a task or criterion
  that covers it.
- **Build**: the Implementer runs the security commands from
  `ENVIRONMENT.md` and fixes findings in the task.
- **Review**: the Reviewer applies the per-diff checklist to every task
  and the deep checklist for trigger areas.
- **Ship**: one integrated review over the full feature diff.

## Trigger areas for the deep review

Authentication, sessions and tokens; authorisation and multi-tenancy;
parsing or rendering untrusted input; database queries and other
interpreters (SQL, shell, templates, LDAP, XPath); file paths, uploads and
downloads; outbound requests built from input (SSRF); cryptography and
randomness; secrets and configuration; serialisation and deserialisation;
new or upgraded dependencies; logging of personal data; infrastructure,
container and CI changes.

## Scanners

Every project's `ENVIRONMENT.md` defines a `security` command combining:

- **Static analysis (SAST)** for the language, plus taint analysis where
  available.
- **Dependency audit (SCA)** against an advisory database.
- **Secret scanning** of the diff and history.
- **Container and IaC scanning** when the project ships images or
  infrastructure.

Rules for tools:
- Pin scanner versions and verify downloads (checksums or signatures).
  Security tools are themselves supply-chain targets.
- A finding is fixed, or suppressed in code with a comment giving the
  reason and the reviewer's agreement. Never suppress in bulk, never
  lower a tool's level to get green.
- Scanners miss logic flaws (broken authorisation, business-rule abuse).
  They complement the checklist; they never replace it.

## Non-negotiables

- No secrets in code, tests, fixtures, logs, commit messages, images, or
  agent prompts. Use the environment or a secret manager; use obviously
  fake values in tests.
- Deny by default for authorisation; check on the server side for every
  request, at the resource level.
- Treat all external input as hostile until validated at the boundary;
  encode on output for the context it is written to.
- Parameterised queries and safe APIs instead of string-built commands.
- Use the platform's vetted crypto and secure random source; never
  invent crypto.
- Errors shown to users carry no stack traces, queries or internal
  identifiers.
- Defensive work only: do not write exploit code beyond a minimal test
  that proves a vulnerability is fixed.
