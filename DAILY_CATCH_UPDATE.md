# Daily Catch personalization

This update started from Paper Reef commit a8878c43315f46d883407ee8706107959f4c5267. The source changes are in the daily-catch-v2 review branch.

## Features

- Enter up to 12 research interests and optional excluded phrases in Daily Catch → Interests.
- Broad discovery via Crossref, rotating up to three configured interests per day (last 90 days); no API key is required for the public endpoint.
- Optional Hugging Face Daily Papers feed and optional vision/image/video research exclusion. The latter is heuristic and can miss or over-filter papers.
- Saved title signals plus explicit interests weight the selection. The existing one-catch-per-local-day, single reroll, 50/50 saved/new target (rebalanced if needed), reading and saving workflows remain.
- With no settings, saved unread backlog still works. Signed-in preferences are account-specific; guest settings stay local. Settings changes affect tomorrow or a reroll, not today's existing selection.
- Crossref does not cover all preprints; not all records have abstracts. Only actual Hugging Face votes are used for popularity.
- New accounts start with empty topics; existing remote topics and papers stay intact.
- Signed-in archives are no longer written to shared browser cache. Legacy local data can be explicitly recovered in a guest session, exported and imported into the appropriate account; do not recover data that is not yours.
- Archive read failures block the archive instead of initiating an overwrite. Concurrent independent-device archive edits still have last-writer-wins limitations. Research Radar is not part of this update.

## Database migration

The following migrations were applied to the Paper Reef Supabase project on 2026-12-27. The repository timestamps match the production migration history:

- supabase/migrations/20261227082917_discovery_preferences.sql
- supabase/migrations/20261227082959_discovery_preferences_least_privilege.sql

The first creates only the preference table with owner-scoped RLS. The second revokes all inherited anonymous/authenticated/public permissions and grants authenticated SELECT, INSERT and UPDATE only. Existing archive and catch tables were not modified. Their owner policies were inspected. A rollback-only test verified owner read/insert/upsert, denial of another identity's read/update/upsert, and no remaining test rows. Anon has no table access; authenticated cannot delete or truncate it.

If setting up a separate fresh database, review and apply both migrations in order. Do not reapply to the existing project if already recorded.

## Before deployment

1. Export a backup of your archive while signed in.
2. Run npm ci, node --test tests/dailyCatch.test.js, and npm run build.
3. Smoke-test two Google accounts and a guest, actual API responses, account switches and cross-device Daily Catch consistency. Database isolation has been tested; browser-level two-account integration remains unverified.
4. Merge the review branch only after checks. The existing Pages workflow deploys pushes to main.

## Suggested settings

Multilingual LLM; mechanistic interpretability; representation geometry; lexical semantics; language model evaluation; cross-lingual transfer. Enable the two optional vision and AI-feed settings as appropriate.

## Validation

Seven unit tests and the production Vite build passed locally; live database ownership and rollback-only checks passed. The active production site is not changed until main is merged.
