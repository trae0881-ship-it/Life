# KP Validation Dashboard Diagnostics

**Status:** Local application change implemented; database status unknown; not deployed.

## Finding

The reported text was produced by the dashboard client whenever the API returned a non-success response or an unexpected payload shape. The API's GET handler then replaced unexpected data-loading errors with a generic 503 and logged only the exception type. This combination concealed the actionable failure from Super Admins.

The GET path also reads the persisted KP review tables introduced by:

- `20261203110000_kp_reference_review_workflow`
- `20261203112800_kp_historical_event_review`

If either migration is absent from the target database, those queries can fail and cause the dashboard request to return 503. The repository history records that no database migration status was queried, so an unapplied migration is a possible cause, not a confirmed diagnosis. No Railway or production database connection was made for this change.

## Changes

- The authorized GET handler now includes sanitized exception type, message, and Prisma error code in the 503 response. The route authorizes the caller before dashboard data is loaded or diagnostics are returned.
- Connection strings and common token/password assignments are redacted before diagnostic details are sent.
- The client displays the API error, diagnostic message, error code, and HTTP status instead of replacing them with a generic message.
- GET accepts a positive `page` query parameter and returns pagination metadata for pending submissions, review history, and discrepancies. Lists are returned in 25-item pages; the dashboard offers previous/next controls.
- Existing loading, retry, and empty-list states remain in place.

## Validation and release safety

The change does not add or apply a Prisma migration, connect to Railway, or alter application data. Before deploying to an environment, an authorized operator should verify its PostgreSQL service identity and take the required backup, then check migration status and follow the project's staging-first procedure. Do not infer database migration status from local Prisma schema validation.

No historical training dataset, consent workflow, training job, production ruleset, or new Super Admin screen was created by this dashboard fix. Those requirements remain separate implementation work and must not be represented as complete.
