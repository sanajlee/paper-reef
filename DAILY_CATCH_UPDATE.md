# Daily Catch personalization

This is a local source update based on the supplied Paper Reef snapshot
(a8878c43315f46d883407ee8706107959f4c5267). It has not been deployed.

## Features

- Enter up to 12 research interests and optional excluded phrases in Daily Catch → Interests.
- Broad discovery via Crossref, searching up to three interests per day, rotating by date (last 90 days). No API key is required for this public endpoint.
- Optional Hugging Face Daily Papers feed. This is useful for AI researchers, but not enabled by default.
- Optional exclusion of vision/image/video model research; the existing regular-expression approach is heuristic and can miss or over-filter papers.
- Saved title signals plus explicit interests weight the selection.
- Existing one-catch-per-local-day and single reroll behavior, 50/50 saved/new target (rebalanced if no candidates), reading and saving workflows remain.
- With no settings, saved unread backlog still works. Post-login settings belong to the signed-in account; guest settings stay local. Existing daily assignments are not replaced by settings edits; tomorrow or a reroll uses the new settings.
- Crossref does not cover all preprints, not all results have abstracts, and popularity is used only when actual HF votes are available. No live trending inference is claimed for Crossref.
- New accounts start with empty topics. Existing remote topics/papers are preserved.
- Signed-in account data is no longer written to shared browser cache. Old unscoped local archive keys remain untouched. A guest can explicitly recover the old cache (only if it belongs to them), export it, and import it into the appropriate account. A new account never automatically imports another session's cache.
- Archive read errors now block the archive instead of initiating an overwrite. Existing JSON snapshot sync still has last-writer-wins limitations when independent devices edit concurrently. This update does not implement the Research Radar API.

## Deployment order

1. Export your current Paper Reef archive as a backup while signed in.
2. Verify RLS policies on the existing `paper_reef_data` and `paper_reef_daily_catches` tables only allow the authenticated owner. Their actual database definitions were not in the source ZIP.
3. Review and apply the additive migration in the existing Supabase project's SQL Editor:
   `supabase/migrations/202612270001_discovery_preferences.sql`.
   It creates only the user-owned preferences table and its RLS policies.
4. Integrate this source update into your existing checkout. Keep existing secrets and environment variables; the ZIP contains none. If the remote repository has advanced from the supplied commit, merge rather than overwriting newer edits.
5. Run `npm ci`, `node --test tests/dailyCatch.test.js` and `npm run build`.
6. Test with two separate Google accounts and a logged-out guest. Confirm preference isolation, no archive exposure on account switches, same catch across two devices, reroll, and actual Crossref/Hugging Face requests. Existing GitHub Pages workflow deploys after a main-branch push.

## Suggested settings for Sol

- multilingual LLM
- mechanistic interpretability
- representation geometry
- lexical semantics
- language model evaluation
- cross-lingual transfer

Enable both “Exclude primarily vision, image and video model research”
and “Include Hugging Face AI papers”.

## Validation performed

- Offline unit tests (7) cover configuration, discovery filtering, mocked Crossref responses, source failure, relevance, deduplication and backlog behavior.
- Production Vite compilation passed. No live Supabase credentials were used;
  authentication, database migration, cross-device behavior and external API
  network responses require a staging smoke test before production deployment.
