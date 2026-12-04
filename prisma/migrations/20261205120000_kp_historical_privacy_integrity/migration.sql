CREATE TYPE "KpHistoricalKundaliConsentType" AS ENUM ('STORAGE', 'RESEARCH');
CREATE TYPE "KpHistoricalKundaliConsentStatus" AS ENUM ('GRANTED', 'WITHDRAWN');
CREATE TYPE "KpHistoricalKundaliConsentSource" AS ENUM (
  'SIGNED_DOCUMENT',
  'RECORDED_VERBAL',
  'WITNESSED_WRITTEN'
);

ALTER TABLE "KpHistoricalKundaliRecord"
  ADD COLUMN "birthDataHmac" VARCHAR(64),
  ADD COLUMN "birthDataHmacKeyVersion" VARCHAR(32),
  ADD COLUMN "consentEvidenceReviewed" BOOLEAN NOT NULL DEFAULT false,
  ALTER COLUMN "ayanamsa" DROP NOT NULL;

ALTER TABLE "KpHistoricalKundaliRecord"
  ADD CONSTRAINT "KpHistoricalKundaliRecord_birth_hmac_check"
  CHECK (
    ("birthDataHmac" IS NULL AND "birthDataHmacKeyVersion" IS NULL)
    OR (
      "birthDataHmac" ~ '^[A-Fa-f0-9]{64}$'
      AND "birthDataHmacKeyVersion" ~ '^V[1-9][0-9]*$'
    )
  );

CREATE UNIQUE INDEX "KpHistoricalKundaliRecord_birthDataHmac_key"
  ON "KpHistoricalKundaliRecord"("birthDataHmac");

CREATE TABLE "KpHistoricalKundaliConsentEvidence" (
  "id" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "consentType" "KpHistoricalKundaliConsentType" NOT NULL,
  "disclosureVersion" VARCHAR(80) NOT NULL,
  "disclosureText" TEXT NOT NULL,
  "disclosureSha256" VARCHAR(64) NOT NULL,
  "affirmativeAction" VARCHAR(32) NOT NULL,
  "consentedAt" TIMESTAMP(3) NOT NULL,
  "attestingPersonReferenceId" VARCHAR(80),
  "evidenceSource" "KpHistoricalKundaliConsentSource" NOT NULL,
  "evidenceReference" VARCHAR(255),
  "status" "KpHistoricalKundaliConsentStatus" NOT NULL DEFAULT 'GRANTED',
  "withdrawnAt" TIMESTAMP(3),
  CONSTRAINT "KpHistoricalKundaliConsentEvidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KpHistoricalKundaliConsentEvidence_disclosure_hash_check"
    CHECK ("disclosureSha256" ~ '^[A-Fa-f0-9]{64}$'),
  CONSTRAINT "KpHistoricalKundaliConsentEvidence_affirmative_action_check"
    CHECK ("affirmativeAction" = 'AFFIRMATIVE'),
  CONSTRAINT "KpHistoricalKundaliConsentEvidence_status_check"
    CHECK (
      ("status" = 'GRANTED' AND "withdrawnAt" IS NULL
        AND "attestingPersonReferenceId" IS NOT NULL AND "evidenceReference" IS NOT NULL)
      OR ("status" = 'WITHDRAWN' AND "withdrawnAt" IS NOT NULL
        AND "attestingPersonReferenceId" IS NULL AND "evidenceReference" IS NULL)
    )
);

CREATE UNIQUE INDEX "KpHistoricalKundaliConsentEvidence_recordId_consentType_key"
  ON "KpHistoricalKundaliConsentEvidence"("recordId", "consentType");
CREATE INDEX "KpHistoricalKundaliConsentEvidence_recordId_status_idx"
  ON "KpHistoricalKundaliConsentEvidence"("recordId", "status");

ALTER TABLE "KpHistoricalKundaliConsentEvidence"
  ADD CONSTRAINT "KpHistoricalKundaliConsentEvidence_recordId_fkey"
  FOREIGN KEY ("recordId") REFERENCES "KpHistoricalKundaliRecord"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "KpHistoricalKundaliBirthDataHmac" (
  "id" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "keyVersion" VARCHAR(32) NOT NULL,
  "hash" VARCHAR(64) NOT NULL,
  CONSTRAINT "KpHistoricalKundaliBirthDataHmac_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KpHistoricalKundaliBirthDataHmac_hash_check"
    CHECK ("hash" ~ '^[A-Fa-f0-9]{64}$' AND "keyVersion" ~ '^V[1-9][0-9]*$')
);

CREATE UNIQUE INDEX "KpHistoricalKundaliBirthDataHmac_keyVersion_hash_key"
  ON "KpHistoricalKundaliBirthDataHmac"("keyVersion", "hash");
CREATE INDEX "KpHistoricalKundaliBirthDataHmac_recordId_idx"
  ON "KpHistoricalKundaliBirthDataHmac"("recordId");

ALTER TABLE "KpHistoricalKundaliBirthDataHmac"
  ADD CONSTRAINT "KpHistoricalKundaliBirthDataHmac_recordId_fkey"
  FOREIGN KEY ("recordId") REFERENCES "KpHistoricalKundaliRecord"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "KpHistoricalKundaliAuditLog"
  ALTER COLUMN "recordId" TYPE TEXT USING "recordId"::TEXT;

ALTER TABLE "KpHistoricalKundaliAuditLog"
  ADD CONSTRAINT "KpHistoricalKundaliAuditLog_recordId_fkey"
  FOREIGN KEY ("recordId") REFERENCES "KpHistoricalKundaliRecord"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "guardKpHistoricalKundaliRecordMutation"() RETURNS trigger AS $$
DECLARE
  reviewed_role TEXT;
  granted_count INTEGER;
  evidence_count INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'KP historical Kundali records cannot be deleted';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW."dataset" <> 'PENDING_REVIEW'
      OR NEW."birthDataSha256" IS NOT NULL
      OR NEW."birthDataHmac" IS NULL
      OR NEW."birthDataHmacKeyVersion" IS NULL
      OR NEW."consentStorage" IS NOT TRUE
      OR NEW."consentResearch" IS NOT TRUE
      OR NEW."reviewedByUserId" IS NOT NULL
      OR NEW."reviewedAt" IS NOT NULL
      OR NEW."reviewNotes" IS NOT NULL
      OR NEW."consentEvidenceReviewed" IS NOT FALSE THEN
      RAISE EXCEPTION 'New KP historical Kundali records must be pending, consented, and HMAC-protected';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD."dataset" = 'WITHDRAWN' THEN
    RAISE EXCEPTION 'Withdrawn KP historical Kundali records are immutable';
  END IF;

  IF OLD."birthDataHmac" IS NULL
    AND NEW."birthDataHmac" IS NOT NULL
    AND NEW."birthDataHmacKeyVersion" IS NOT NULL
    AND (to_jsonb(NEW) - ARRAY['birthDataHmac', 'birthDataHmacKeyVersion', 'updatedAt'])
      = (to_jsonb(OLD) - ARRAY['birthDataHmac', 'birthDataHmacKeyVersion', 'updatedAt']) THEN
    RETURN NEW;
  END IF;

  IF NEW."dataset" = 'WITHDRAWN' THEN
    IF OLD."consentWithdrawnAt" IS NOT NULL
      OR NEW."consentWithdrawnAt" IS NULL
      OR (to_jsonb(NEW) - ARRAY[
        'dataset', 'recordId', 'personReferenceId', 'birthDataSha256', 'birthDataHmac',
        'birthDataHmacKeyVersion', 'dateOfBirth', 'exactBirthTime', 'birthCity', 'latitude',
        'longitude', 'timeZone', 'birthTimeAccuracy', 'birthTimeSource', 'gender', 'ayanamsa',
        'calculatedChart', 'engineVersion', 'calculatedAt', 'consentStorage', 'consentResearch',
        'consentWithdrawnAt', 'consentEvidenceReviewed', 'reviewNotes', 'updatedAt'
      ]) IS DISTINCT FROM
      (to_jsonb(OLD) - ARRAY[
        'dataset', 'recordId', 'personReferenceId', 'birthDataSha256', 'birthDataHmac',
        'birthDataHmacKeyVersion', 'dateOfBirth', 'exactBirthTime', 'birthCity', 'latitude',
        'longitude', 'timeZone', 'birthTimeAccuracy', 'birthTimeSource', 'gender', 'ayanamsa',
        'calculatedChart', 'engineVersion', 'calculatedAt', 'consentStorage', 'consentResearch',
        'consentWithdrawnAt', 'consentEvidenceReviewed', 'reviewNotes', 'updatedAt'
      ])
      OR NEW."recordId" IS NOT NULL
      OR NEW."personReferenceId" IS NOT NULL
      OR NEW."birthDataSha256" IS NOT NULL
      OR NEW."birthDataHmac" IS NOT NULL
      OR NEW."birthDataHmacKeyVersion" IS NOT NULL
      OR NEW."dateOfBirth" IS NOT NULL
      OR NEW."exactBirthTime" IS NOT NULL
      OR NEW."birthCity" IS NOT NULL
      OR NEW."latitude" IS NOT NULL
      OR NEW."longitude" IS NOT NULL
      OR NEW."timeZone" IS NOT NULL
      OR NEW."birthTimeAccuracy" IS NOT NULL
      OR NEW."birthTimeSource" IS NOT NULL
      OR NEW."gender" IS NOT NULL
      OR NEW."ayanamsa" IS NOT NULL
      OR NEW."calculatedChart" IS NOT NULL
      OR NEW."engineVersion" IS NOT NULL
      OR NEW."calculatedAt" IS NOT NULL
      OR NEW."consentStorage" IS NOT FALSE
      OR NEW."consentResearch" IS NOT FALSE
      OR NEW."consentWithdrawnAt" IS NULL
      OR NEW."consentEvidenceReviewed" IS NOT FALSE
      OR NEW."reviewNotes" IS NOT NULL THEN
      RAISE EXCEPTION 'Consent withdrawal must purge birth, chart, duplicate, and review data';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD."dataset" <> 'PENDING_REVIEW'
    OR NEW."dataset" NOT IN ('DEVELOPMENT', 'VALIDATION', 'REJECTED') THEN
    RAISE EXCEPTION 'KP historical Kundali records allow only one pending-to-final review transition';
  END IF;

  IF (to_jsonb(NEW) - ARRAY['dataset', 'reviewedByUserId', 'reviewedAt', 'reviewNotes',
      'consentEvidenceReviewed', 'updatedAt'])
    IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['dataset', 'reviewedByUserId', 'reviewedAt', 'reviewNotes',
      'consentEvidenceReviewed', 'updatedAt']) THEN
    RAISE EXCEPTION 'KP historical Kundali birth and chart evidence is immutable';
  END IF;

  IF NEW."reviewedByUserId" IS NULL
    OR NEW."reviewedByUserId" = NEW."submittedByUserId"
    OR NEW."reviewedAt" IS NULL
    OR NEW."reviewedAt" < NEW."submittedAt"
    OR NEW."reviewNotes" IS NULL
    OR length(btrim(NEW."reviewNotes")) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'KP historical Kundali review is incomplete or self-approved';
  END IF;

  SELECT role::TEXT INTO reviewed_role
  FROM "User"
  WHERE id = NEW."reviewedByUserId";
  IF reviewed_role IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Only a Super Admin may review KP historical Kundali records';
  END IF;

  IF NEW."dataset" IN ('DEVELOPMENT', 'VALIDATION')
    AND NEW."consentEvidenceReviewed" IS NOT TRUE THEN
    RAISE EXCEPTION 'Research datasets require recorded consent-evidence review';
  END IF;

  IF NEW."dataset" IN ('DEVELOPMENT', 'VALIDATION') THEN
    SELECT count(*) INTO evidence_count
    FROM "KpHistoricalKundaliConsentEvidence"
    WHERE "recordId" = NEW."id";
    SELECT count(*) INTO granted_count
    FROM "KpHistoricalKundaliConsentEvidence"
    WHERE "recordId" = NEW."id" AND "status" = 'GRANTED';
    IF evidence_count <> 2 OR granted_count <> 2 THEN
      RAISE EXCEPTION 'KP historical Kundali research review requires separate active consent evidence';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliRecord_lifecycle_trigger"
  BEFORE INSERT OR UPDATE OR DELETE ON "KpHistoricalKundaliRecord"
  FOR EACH ROW EXECUTE FUNCTION "guardKpHistoricalKundaliRecordMutation"();

CREATE FUNCTION "guardKpHistoricalKundaliConsentMutation"() RETURNS trigger AS $$
DECLARE
  person_reference TEXT;
  expected_version TEXT;
  expected_text TEXT;
  expected_hash TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'KP historical Kundali consent evidence cannot be deleted';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD."status" <> 'GRANTED'
      OR NEW."status" <> 'WITHDRAWN'
      OR NEW."withdrawnAt" IS NULL
      OR NEW."attestingPersonReferenceId" IS NOT NULL
      OR NEW."evidenceReference" IS NOT NULL
      OR (to_jsonb(NEW) - ARRAY['status', 'withdrawnAt', 'attestingPersonReferenceId', 'evidenceReference'])
        IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY['status', 'withdrawnAt', 'attestingPersonReferenceId', 'evidenceReference']) THEN
      RAISE EXCEPTION 'Consent evidence permits only one irreversible withdrawal transition';
    END IF;
    RETURN NEW;
  END IF;

  SELECT "personReferenceId" INTO person_reference
  FROM "KpHistoricalKundaliRecord"
  WHERE id = NEW."recordId";
  IF person_reference IS NULL OR person_reference IS DISTINCT FROM NEW."attestingPersonReferenceId" THEN
    RAISE EXCEPTION 'Consent attestation must match the record pseudonym';
  END IF;

  IF NEW."consentType" = 'STORAGE' THEN
    expected_version := 'kp-storage-consent-v1';
    expected_text := 'I explicitly consent to LIFE storing my birth details and calculated KP chart for the historical research record identified to me. I understand this is optional and may be withdrawn.';
    expected_hash := 'b1e5a7fb14a994c8f27f38606386059d12d3be86978b75a4556f4b240bf4168f';
  ELSE
    expected_version := 'kp-research-consent-v2';
    expected_text := 'I separately explicitly consent to my pseudonymized birth details, calculated KP chart, and verified historical events being used for LIFE KP research and validation. My identifiable customer records will not be added automatically or used to answer another customer''s query. I understand this is optional and may be withdrawn.';
    expected_hash := '6f9a9f18250a0ae0e7c4f5b83a8287eb7f1e50416e8272b17198be286a9b6214';
  END IF;

  IF NEW."disclosureVersion" <> expected_version
    OR NEW."disclosureText" <> expected_text
    OR NEW."disclosureSha256" <> expected_hash
    OR NEW."affirmativeAction" <> 'AFFIRMATIVE'
    OR NEW."status" <> 'GRANTED'
    OR NEW."withdrawnAt" IS NOT NULL
    OR NEW."evidenceReference" !~ '^[A-Za-z0-9][A-Za-z0-9._-]{2,254}$' THEN
    RAISE EXCEPTION 'Consent evidence does not match an active immutable disclosure';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliConsentEvidence_mutation_trigger"
  BEFORE INSERT OR UPDATE OR DELETE ON "KpHistoricalKundaliConsentEvidence"
  FOR EACH ROW EXECUTE FUNCTION "guardKpHistoricalKundaliConsentMutation"();

CREATE FUNCTION "guardKpHistoricalKundaliBirthHmacMutation"() RETURNS trigger AS $$
DECLARE
  parent_dataset "KpHistoricalKundaliDataset";
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'KP historical birth HMAC aliases are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN
    SELECT "dataset" INTO parent_dataset
    FROM "KpHistoricalKundaliRecord"
    WHERE id = OLD."recordId";
    IF parent_dataset <> 'WITHDRAWN' THEN
      RAISE EXCEPTION 'Birth-data HMAC aliases may be purged only after consent withdrawal';
    END IF;
    RETURN OLD;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "KpHistoricalKundaliRecord"
    WHERE id = NEW."recordId" AND "dataset" <> 'WITHDRAWN'
  ) THEN
    RAISE EXCEPTION 'Birth-data HMAC alias must reference an active historical record';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliBirthDataHmac_mutation_trigger"
  BEFORE INSERT OR UPDATE OR DELETE ON "KpHistoricalKundaliBirthDataHmac"
  FOR EACH ROW EXECUTE FUNCTION "guardKpHistoricalKundaliBirthHmacMutation"();

CREATE FUNCTION "assertKpHistoricalKundaliConsentState"() RETURNS trigger AS $$
DECLARE
  target_record_id TEXT;
  record_state "KpHistoricalKundaliDataset";
  record_submitted_at TIMESTAMP(3);
  storage_count INTEGER;
  research_count INTEGER;
  granted_count INTEGER;
  total_count INTEGER;
  required_audit_action TEXT;
  audit_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'KpHistoricalKundaliRecord' THEN
    target_record_id := NEW."id";
  ELSE
    target_record_id := NEW."recordId";
  END IF;

  SELECT "dataset", "submittedAt" INTO record_state, record_submitted_at
  FROM "KpHistoricalKundaliRecord"
  WHERE id = target_record_id;
  IF record_state IS NULL THEN
    RAISE EXCEPTION 'Consent evidence must reference an existing historical record';
  END IF;

  SELECT count(*) FILTER (WHERE "consentType" = 'STORAGE'),
    count(*) FILTER (WHERE "consentType" = 'RESEARCH'),
    count(*) FILTER (WHERE "status" = 'GRANTED'),
    count(*)
  INTO storage_count, research_count, granted_count, total_count
  FROM "KpHistoricalKundaliConsentEvidence"
  WHERE "recordId" = target_record_id;

  IF record_state = 'WITHDRAWN' THEN
    IF granted_count <> 0 THEN
      RAISE EXCEPTION 'Withdrawn records cannot retain active consent';
    END IF;
  ELSIF TG_TABLE_NAME = 'KpHistoricalKundaliRecord'
    AND TG_OP = 'UPDATE'
    AND OLD."dataset" IS NOT DISTINCT FROM NEW."dataset" THEN
    NULL;
  ELSIF storage_count <> 1 OR research_count <> 1 OR granted_count <> 2 OR total_count <> 2 THEN
    RAISE EXCEPTION 'Active records require separate storage and research consent evidence';
  ELSIF EXISTS (
    SELECT 1 FROM "KpHistoricalKundaliConsentEvidence"
    WHERE "recordId" = target_record_id AND "consentedAt" > record_submitted_at
  ) THEN
    RAISE EXCEPTION 'Consent must be granted before record submission';
  END IF;

  IF TG_TABLE_NAME = 'KpHistoricalKundaliRecord' THEN
    IF TG_OP = 'INSERT' THEN
      required_audit_action := 'CREATED';
      SELECT count(*) INTO audit_count
      FROM "KpHistoricalKundaliAuditLog"
      WHERE "recordId" = NEW."id"
        AND "actorUserId" = NEW."submittedByUserId"
        AND "action"::TEXT = required_audit_action;
      IF audit_count <> 1 THEN
        RAISE EXCEPTION 'KP historical Kundali creation requires a transaction-bound audit entry';
      END IF;
    ELSIF OLD."dataset" IS DISTINCT FROM NEW."dataset" THEN
      required_audit_action := CASE
        WHEN NEW."dataset" IN ('DEVELOPMENT', 'VALIDATION') THEN 'APPROVED'
        WHEN NEW."dataset" = 'REJECTED' THEN 'REJECTED'
        WHEN NEW."dataset" = 'WITHDRAWN' THEN 'CONSENT_WITHDRAWN'
        ELSE NULL
      END;
      IF required_audit_action IS NULL THEN
        RAISE EXCEPTION 'KP historical Kundali state changes require an audit action';
      END IF;
      SELECT count(*) INTO audit_count
      FROM "KpHistoricalKundaliAuditLog"
      WHERE "recordId" = NEW."id"
        AND (NEW."dataset" = 'WITHDRAWN' OR "actorUserId" = NEW."reviewedByUserId")
        AND "action"::TEXT = required_audit_action
        AND (
          (required_audit_action = 'CONSENT_WITHDRAWN'
            AND "details"->>'birthDataAndChartPurged' = 'true')
          OR (required_audit_action = 'APPROVED'
            AND "details"->>'dataset' = NEW."dataset"::TEXT)
          OR (required_audit_action = 'REJECTED'
            AND "details"->>'dataset' = 'REJECTED')
        );
      IF audit_count <> 1 THEN
        RAISE EXCEPTION 'KP historical Kundali state changes require a transaction-bound audit entry';
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "KpHistoricalKundaliRecord_consent_state_trigger"
  AFTER INSERT OR UPDATE ON "KpHistoricalKundaliRecord"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "assertKpHistoricalKundaliConsentState"();

CREATE CONSTRAINT TRIGGER "KpHistoricalKundaliConsentEvidence_state_trigger"
  AFTER INSERT OR UPDATE ON "KpHistoricalKundaliConsentEvidence"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "assertKpHistoricalKundaliConsentState"();

CREATE FUNCTION "guardKpHistoricalKundaliAuditInsert"() RETURNS trigger AS $$
DECLARE
  actor_role TEXT;
  record_state "KpHistoricalKundaliDataset";
  submitter_id TEXT;
  reviewer_id TEXT;
  expected_dataset TEXT;
BEGIN
  SELECT role::TEXT INTO actor_role FROM "User" WHERE id = NEW."actorUserId";
  IF actor_role IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'KP historical Kundali audit actors must be Super Admins';
  END IF;
  SELECT "dataset", "submittedByUserId", "reviewedByUserId"
    INTO record_state, submitter_id, reviewer_id
  FROM "KpHistoricalKundaliRecord"
  WHERE id = NEW."recordId";

  IF NEW."action" = 'CREATED' THEN
    IF record_state <> 'PENDING_REVIEW'
      OR submitter_id IS DISTINCT FROM NEW."actorUserId"
      OR NEW."details" - ARRAY['dataset', 'consentVersion'] IS DISTINCT FROM '{}'::JSONB
      OR NEW."details"->>'dataset' IS DISTINCT FROM 'PENDING_REVIEW'
      OR NEW."details"->>'consentVersion' IS DISTINCT FROM 'kp-historical-consent-v2' THEN
      RAISE EXCEPTION 'KP historical creation audit may contain only safe fixed metadata';
    END IF;
  ELSIF NEW."action" IN ('APPROVED', 'REJECTED') THEN
    expected_dataset := CASE
      WHEN NEW."action" = 'APPROVED' THEN record_state::TEXT
      ELSE 'REJECTED'
    END;
    IF reviewer_id IS DISTINCT FROM NEW."actorUserId"
      OR (NEW."action" = 'APPROVED' AND record_state NOT IN ('DEVELOPMENT', 'VALIDATION'))
      OR NEW."details" - ARRAY['dataset'] IS DISTINCT FROM '{}'::JSONB
      OR NEW."details"->>'dataset' IS DISTINCT FROM expected_dataset THEN
      RAISE EXCEPTION 'KP historical review audit may contain only dataset metadata';
    END IF;
  ELSIF NEW."action" = 'CONSENT_WITHDRAWN' THEN
    IF record_state <> 'WITHDRAWN'
      OR NEW."details" - ARRAY['consentVersion', 'birthDataAndChartPurged'] IS DISTINCT FROM '{}'::JSONB
      OR NEW."details"->>'consentVersion' NOT IN ('kp-historical-consent-v2', 'kp-research-consent-v1')
      OR NEW."details"->>'birthDataAndChartPurged' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'KP historical withdrawal audit may contain only safe fixed metadata';
    END IF;
  ELSIF NEW."action" = 'HMAC_BACKFILLED' THEN
    IF record_state = 'WITHDRAWN'
      OR NEW."details" - ARRAY['birthDataHmacBackfilled', 'keyVersions'] IS DISTINCT FROM '{}'::JSONB
      OR NEW."details"->>'birthDataHmacBackfilled' IS DISTINCT FROM 'true'
      OR jsonb_typeof(NEW."details"->'keyVersions') IS DISTINCT FROM 'array'
      OR jsonb_array_length(NEW."details"->'keyVersions') < 1
      OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(NEW."details"->'keyVersions') AS version(value)
        WHERE value !~ '^V[1-9][0-9]*$'
      ) THEN
      RAISE EXCEPTION 'HMAC backfill audit may contain only safe key-version metadata';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliAuditLog_safe_insert_trigger"
  BEFORE INSERT ON "KpHistoricalKundaliAuditLog"
  FOR EACH ROW EXECUTE FUNCTION "guardKpHistoricalKundaliAuditInsert"();

CREATE FUNCTION "guardKpHistoricalKundaliSensitiveTruncate"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'KP historical Kundali evidence and audit tables cannot be truncated';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliConsentEvidence_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpHistoricalKundaliConsentEvidence"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpHistoricalKundaliSensitiveTruncate"();
CREATE TRIGGER "KpHistoricalKundaliBirthDataHmac_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpHistoricalKundaliBirthDataHmac"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpHistoricalKundaliSensitiveTruncate"();
CREATE TRIGGER "KpHistoricalKundaliRecord_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpHistoricalKundaliRecord"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpHistoricalKundaliSensitiveTruncate"();
CREATE TRIGGER "KpHistoricalKundaliAuditLog_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpHistoricalKundaliAuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpHistoricalKundaliSensitiveTruncate"();

COMMENT ON FUNCTION "guardKpHistoricalKundaliRecordMutation"() IS
  'Enforces one-way review, immutable evidence, and full consent-withdrawal purge. PostgreSQL owners/superusers can disable triggers.';
COMMENT ON FUNCTION "guardKpHistoricalKundaliConsentMutation"() IS
  'Consent evidence is immutable except for a single irreversible withdrawal that redacts attestation identifiers.';
