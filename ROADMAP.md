# Skill Tracker roadmap

This is a proposed roadmap, not a list of shipped features. Each phase is
reviewed independently. Preserve existing accounts and data, use the current
Angular/Supabase architecture and avoid mandatory paid services.

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| 1. Foundation | README, branding, CI, contribution standards, complete schema, seed and setup | Fresh installation verified |
| 2. UI/UX | Responsive layouts, design tokens, skeletons, motion, accessibility | Existing flows work in both themes and mobile/desktop |
| 3. Core | Pomodoro history and recovery, subjects, tags, notes, heatmap, weekly review, search, backup | Core workflows and regressions tested |
| 4. Revision | Spaced repetition, mastery ratings, review queue and history | Deterministic scheduling and timezone tests pass |
| 5. Planner | Daily goals, focus tracking, analytics and reports | Accurate aggregates and configurable plans |
| 6. Roadmaps | Versioned JSON templates, preview, import/export, community contributions | Safe validated imports and useful starter templates |
| 7. Community | Achievements, opt-in public profiles, collaborative milestones, certificates | Private information remains private |
| 8. Release | Offline queue, conflicts, RLS audit, performance, E2E, PWA and release | Staging verification and release review |

## Foundation blockers

- Obtain a sanitized schema-only export of the existing Supabase database,
  including application tables, policies, functions, grants and triggers.
- Validate a fresh database and synthetic seed before changing deployment steps.
- Capture real desktop/mobile screenshots and set repository metadata/social preview.

## Delivery

Use focused branches and pull requests. Review migrations before deployment;
never apply unverified destructive changes to production. Update documentation
and tests alongside each feature. The roadmap can change based on feedback.
