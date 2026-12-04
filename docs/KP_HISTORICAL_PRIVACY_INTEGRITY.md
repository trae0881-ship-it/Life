# KP Historical Consent and Integrity Remediation

This remediation adds immutable consent evidence, versioned keyed birth-data HMACs, a controlled legacy-hash backfill, transactional withdrawal purging, and PostgreSQL lifecycle guards. It does not train models, alter the local KP calculation engine, or change historical event review.

## Migration review and ordering

Two additive migrations follow the historical Kundali foundation: `20261205115900_kp_hmac_backfill_audit_action` adds the backfill audit action, then `20261205120000_kp_historical_privacy_integrity` adds nullable HMAC columns, consent and HMAC-alias tables, integrity triggers, and a foreign key from the existing audit log to the record's actual `TEXT` primary key. It widens the audit reference from `VARCHAR(80)` to `TEXT` and makes `ayanamsa` nullable so withdrawal can purge calculation metadata. They do not drop tables/columns, rewrite historical rows, or synthesize consent.

Before applying in an isolated staging database, inspect the SQL and run a read-only orphan check:

```sql
SELECT count(*) AS orphaned_audit_rows
FROM "KpHistoricalKundaliAuditLog" a
LEFT JOIN "KpHistoricalKundaliRecord" r ON r.id = a."recordId"
WHERE r.id IS NULL;
```

The result must be zero before the audit foreign key is installed. Existing records that have only the former consent booleans receive no fabricated evidence and cannot be approved into a research dataset; they may be rejected or withdrawn.

The migration is forward-only for normal operations. If an application release must be rolled back, leave the migration objects and data in place and roll back only to code that understands the new schema and consent rules. Do not restore the old boolean-only consent or SHA-writing implementation. No reverse SQL is supplied because removing evidence or guards would be destructive. Database owners and PostgreSQL superusers can disable triggers; trigger protections do not replace controlled role grants and application authorization.

## Consent evidence

Storage and research disclosures are distinct, versioned, fixed server-side texts. Each accepted record gets one evidence row for each type, including the exact disclosure and its SHA-256 digest, affirmative action, server timestamp, matching pseudonymous attester reference, enumerated evidence source, and an opaque evidence reference. CSV boolean consent columns are rejected. CSV import requires the same consent version, affirmative action, pseudonymous attester, source, and reference as manual entry.

The record can enter DEVELOPMENT or VALIDATION only after both active evidence rows pass application verification and a different Super Admin confirms they reviewed the evidence. Rejected records do not become research data. Existing boolean values are not migrated to evidence.

The evidence reference must be a non-identifying opaque reference to the underlying artifact; the external artifact itself must be access-controlled separately. The application cannot prove that the external source is genuine merely from a reference string. The reviewer must inspect the cited evidence before approval.

## HMAC key provisioning and rotation

Configure these server-only environment variables in the secret manager. Never use a `NEXT_PUBLIC_` name, commit values, store key material in PostgreSQL, or print it in job output:

```text
KP_BIRTH_HMAC_KEY_VERSION=V1
KP_BIRTH_HMAC_KEY_V1=<base64url encoding of at least 32 cryptographically random bytes>
```

Generate key material in the approved secret-management workflow. Missing, malformed, or unavailable current key material makes record creation fail closed; there is no SHA-256 fallback. The HMAC input is a canonical JSON encoding of normalized date, time, timezone, latitude, and longitude, prefixed with a LIFE KP historical-data domain and key version. HMAC aliases are stored with their key version and a unique `(keyVersion, hash)` constraint. The legacy SHA column remains untouched and is read only during duplicate checks.

For rotation, deploy the new key while retaining every older key:

```text
KP_BIRTH_HMAC_KEY_VERSION=V2
KP_BIRTH_HMAC_KEY_V1=<existing secret>
KP_BIRTH_HMAC_KEY_V2=<new secret>
```

New records write aliases for all configured versions. Run the controlled backfill first with `--dry-run`; investigate every conflict before applying. The command refuses Railway hosts, production-like names, and targets that are not explicitly marked isolated staging. For apply, set `KP_HMAC_BACKFILL_TARGET=isolated-staging` and set `KP_HMAC_BACKFILL_CONFIRM` to the exact isolated test/staging database name:

```powershell
$env:KP_HMAC_BACKFILL_TARGET = "isolated-staging"
npm run kp:hmac-backfill -- --dry-run
$env:KP_HMAC_BACKFILL_CONFIRM = "<exact-isolated-database-name>"
$env:KP_HMAC_BACKFILL_ACTOR_USER_ID = "<existing-super-admin-user-id>"
npm run kp:hmac-backfill -- --apply
```

Apply requires an existing Super Admin ID so each changed record receives a same-transaction `HMAC_BACKFILLED` audit entry containing only key-version metadata. The job reads birth fields only in process, emits aggregate counts only, checks aliases across all configured key versions, and writes each record's HMAC and aliases transactionally. It does not log birth values. Keep all old keys until a completed backfill and independent verification confirm every eligible non-withdrawn record has the new-version alias and the conflict count is zero. Only then may an old key be retired. Backfill is resumable and skips withdrawn/incomplete records. A conflict is reported without writing the conflicting record; do not resolve it by logging or exporting raw birth data.

Legacy SHA values are not transformed by renaming a column. The nullable HMAC fields and alias table are populated by the application job, while the SHA field remains available for legacy duplicate checks. Removal of SHA data is a separate future migration and is intentionally not part of this phase.

## Withdrawal and database role controls

Withdrawal executes in one Prisma transaction: withdraw both consent rows and redact their attester/evidence references; purge birth data, exact time, location, timezone, accuracy/source, chart, ayanamsa, engine/calculation metadata, pseudonymous identifiers, legacy SHA, HMAC fields and aliases; clear review notes and research eligibility; and append a minimal withdrawal audit entry. The append-only audit history is retained. A failure at any point aborts the transaction.

The runtime database role should have only the table privileges required by application requests: SELECT/INSERT/UPDATE for records; SELECT/INSERT/UPDATE for consent evidence; SELECT/INSERT/DELETE for HMAC aliases; and SELECT/INSERT for the audit log. It must not own these tables, create/alter triggers, truncate tables, delete records, or update/delete audit rows. Apply role grants in environment-specific database provisioning, not in this migration. The migration's triggers reject record deletion, invalid/replayed review transitions, self-review, dataset reassignment, consent re-grant, audit mutation, and alias deletion before withdrawal. PostgreSQL owners/superusers can disable triggers, so privileged access remains an operational trust boundary.

## Staging procedure

1. Review the complete migration SQL and confirm the audit orphan query returns zero.
2. Provision the HMAC key in isolated staging only.
3. Apply migrations only to the explicitly selected isolated staging database using the repository's normal migration process.
4. Run the HMAC backfill in dry-run mode, resolve conflicts without exporting raw birth data, then run `--apply`.
5. Run targeted PostgreSQL tests for unauthorized access, valid Super Admin entry/review, failed lifecycle transitions, append-only audit, consent withdrawal/purge, and transaction rollback.
6. Verify migration status and record/alias counts in that isolated environment. Do not infer this state from local schema validation.

No migration has been applied by this change.
