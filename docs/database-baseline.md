# Database baseline (pending)

The existing root SQL scripts are incremental migrations, not a complete
database schema. Do not run them blindly against production or assume they
can initialize a new project.

From a trusted local environment, the maintainer can use a linked Supabase CLI
project to export schema-only definitions:

```sh
supabase db dump --linked --schema public --file schema-export.sql
```

Inspect the export for sensitive literals, credentials and project-specific
identifiers before sharing. Do not export rows, auth users, storage objects,
tokens or secrets. Include application-owned definitions outside public if
applicable, such as triggers on auth.users; verify required extensions,
grants, policies and functions separately. Never commit raw credentials.

Next: reconcile existing migrations with the exported baseline, validate on
a disposable local database, test cross-user RLS and auth/profile creation,
and create synthetic seed data. Document existing-production migration
history separately; do not replay a fresh baseline on production.
