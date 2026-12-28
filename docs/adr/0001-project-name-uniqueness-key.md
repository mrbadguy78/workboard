# 0001: Case-insensitive project name uniqueness through a hashed key column

Status: proposed (2026-12-28, planner, ticket WB-1)

## Context

AC-5 and AC-8 of `docs/work/projects/prd.md` require that two projects
cannot have names that differ only in case, with Unicode case rules (A-4),
and that this holds even when two create requests race. Assumption A-2 sets
no maximum name length. The schema is managed with Doctrine ORM 3.8 and
DBAL 4.6 (`composer.lock`), with attribute mapping in `src/Entity/`.
Doctrine's schema tool cannot describe an expression index such as
`UNIQUE (lower(name))`: generated migrations and `doctrine:schema:validate`
would report it as drift. PostgreSQL `lower()` also depends on the
database's locale, and a B-tree index entry is limited to about 2.7 kB, so
an index on the name itself would reject very long names with a server
error.

## Decision

The `project` table has a `name_key` column: the SHA-256 hex digest (64
characters) of the stored name after Unicode full case folding
(`mb_convert_case($name, MB_CASE_FOLD, 'UTF-8')`). A plain unique constraint
on `name_key`, declared in the Doctrine mapping and in the migration, is the
only duplicate check. The create path inserts and maps a unique-constraint
violation to "a project with this name already exists"; it does not read
first. The `Project` entity derives `name_key` from its name, so no caller
can set it.

Rejected: a unique expression index on `lower(name)` (schema drift in every
future migration diff, locale-dependent folding, index size limit); the
`citext` extension (an extension to install and manage, locale-dependent,
same size limit); an ICU non-deterministic collation on `name` (unverified
support in Doctrine's schema tool, same size limit); an application-only
check before insert (not safe against the race in AC-8).

## Consequences

Uniqueness holds in the database for any name length and does not depend on
the database locale. Folding follows Unicode full case folding, so `Straße`
and `STRASSE` are duplicates as well as `Ärger` and `ärger`. The key is not
readable in the database, and a writer that bypasses the application (raw
SQL) can store a wrong key; the application is the only writer. Unicode
normalisation (NFC) is not applied, so a precomposed and a decomposed form of
the same visible name are different projects. Changing the folding rule
later needs a data migration that recomputes every key.

## Revisit trigger

A second writer to the `project` table outside this application, a need to
search or sort by the folded name in SQL, or a request to treat
canonically equivalent Unicode forms as duplicates.
