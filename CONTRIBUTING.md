# Contributing to Skill Tracker

Thank you for helping improve Skill Tracker.

## Development

Use Node.js 22.12+ (22.x) and npm 11. Run `npm ci`, copy
`src/environments/environment.example.ts` to `src/environments/environment.ts`
and configure a separate development Supabase project. See the README for
authentication, database and optional Drive setup. The full database baseline
is not yet available; do not use production data or credentials for development.

Run `npm start` for local development, `npm test -- --watch=false` for unit tests,
and `npx ng build` for a build using your configured environment.

## Changes and review

- Discuss large changes in an issue before implementing them.
- Branch from main; keep pull requests focused and explain the user impact.
- Add tests for behavior changes and document database changes, including RLS.
- Check responsive layouts, both themes, keyboard access and error states.
- Do not commit generated environments, secrets, real user data or tokens.
- Keep existing data and backup formats compatible, or document a tested migration.
- Report security issues privately as described in SECURITY.md.

Roadmap contributions are welcome; see ROADMAP.md for planned scope.
