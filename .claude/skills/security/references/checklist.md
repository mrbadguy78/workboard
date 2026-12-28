# Security checklists

Mark each item ok, finding, or not applicable in the review report.

## Per-diff checklist (every task)

1. **Input**: every new input from outside (request, file, message, env,
   third-party response) is validated at the boundary for type, length,
   range and format.
2. **Injection**: no query, command, template, path or expression built by
   concatenating input; parameterised or safe APIs used.
3. **Output encoding**: data written to HTML, JSON, CSV, logs, headers or
   shell is encoded for that context.
4. **Authorisation**: new or changed operations check that the caller may
   act on this specific resource (not just that they are logged in).
5. **Secrets**: none added to code, config committed to the repo, tests,
   logs or error messages.
6. **Sensitive data**: personal or secret data is not logged, not returned
   beyond need, and not cached or stored without reason.
7. **Errors**: failures do not leak internals; failure paths deny rather
   than allow.
8. **Dependencies**: any added or upgraded dependency is needed, maintained,
   from the expected publisher, pinned, and passes the audit.
9. **Scanners**: the `security` command ran green or every finding is
   handled.
10. **Tests**: security-relevant criteria have tests, including the
    negative case (forbidden user is refused, malformed input rejected).

## Deep checklists (trigger areas)

### Authentication and sessions
- Credentials hashed with a password hashing function designed for it
  (per the language skill); never reversible encryption.
- Tokens: random from a secure source, expiring, scoped; validated for
  signature, issuer, audience and expiry; no algorithm confusion.
- Session fixation and logout handled; rate limiting or lockout on
  credential endpoints.

### Authorisation and multi-tenancy
- Every query for user-owned data is scoped to the caller or tenant.
- Object identifiers from the client are checked for ownership (no
  insecure direct object references).
- Role and permission checks are server-side, centralised, and tested
  for each role including the forbidden ones.

### Untrusted input, parsing and rendering
- Size limits on bodies, files and collections; no unbounded recursion or
  regular expressions vulnerable to catastrophic backtracking.
- XML parsers with external entities disabled; safe YAML loaders.
- Templates auto-escape; any raw output is justified.

### Files and outbound requests
- Paths resolved and checked against an allowed root (no traversal).
- Uploads: type checked by content, size limited, stored outside the web
  root, served with safe headers.
- Outbound URLs from input are allow-listed; internal and metadata
  addresses blocked (SSRF).

### Cryptography and randomness
- Vetted library only; modern algorithms and modes; keys from the secret
  store; secure random source for anything security-relevant.

### Serialisation
- No native deserialisation of untrusted data into arbitrary types;
  use data-only formats with schemas.

### Dependencies and supply chain
- Lock file updated and committed; versions pinned; licence acceptable;
  no typo-squatted or abandoned packages.

### Logging and privacy
- Security events (login, permission denial, admin actions) are logged
  without secrets or unnecessary personal data.

### Infrastructure, containers and CI
- Images pinned by version or digest, run as non-root, minimal base.
- No secrets baked into images or CI logs.
- CI permissions least-privilege; third-party CI actions pinned.
