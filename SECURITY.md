# Security policy

The hosted application and current main branch are the primary supported versions.

## Reporting a vulnerability

Use GitHub private vulnerability reporting if enabled on the repository.
If unavailable, contact the maintainer privately through contact information
on their GitHub profile. Do not publish exploit details in public issues.

Include the affected version, reproduction steps, impact and suggested mitigation
if available. Redact personal information, credentials and tokens. Do not test
against other users' accounts or production data without authorization.

## Development safeguards

Supabase row-level security is the authorization boundary. Never place service
role keys or OAuth client secrets in frontend code. Keep Google refresh tokens
server-side. Review RLS for all new tables and functions, including cross-user
access, and test migrations in a disposable database first.
