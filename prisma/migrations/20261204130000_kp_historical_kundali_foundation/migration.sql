CREATE TYPE "KpHistoricalKundaliDataset" AS ENUM ('PENDING_REVIEW', 'DEVELOPMENT', 'VALIDATION', 'REJECTED', 'WITHDRAWN');
CREATE TYPE "KpHistoricalKundaliAuditAction" AS ENUM ('CREATED', 'APPROVED', 'REJECTED', 'CONSENT_WITHDRAWN');

CREATE TABLE "KpHistoricalKundaliRecord" (
  "id" TEXT NOT NULL,
  "recordId" VARCHAR(80),
  "personReferenceId" VARCHAR(80),
  "birthDataSha256" VARCHAR(64),
  "dateOfBirth" VARCHAR(10),
  "exactBirthTime" VARCHAR(8),
  "birthCity" VARCHAR(160),
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "timeZone" VARCHAR(100),
  "birthTimeAccuracy" VARCHAR(32),
  "birthTimeSource" VARCHAR(500),
  "gender" VARCHAR(32),
  "ayanamsa" VARCHAR(32) NOT NULL DEFAULT 'Krishnamurti',
  "calculatedChart" JSONB,
  "engineVersion" VARCHAR(120),
  "calculatedAt" TIMESTAMP(3),
  "consentStorage" BOOLEAN NOT NULL DEFAULT false,
  "consentResearch" BOOLEAN NOT NULL DEFAULT false,
  "consentVersion" VARCHAR(40) NOT NULL,
  "consentedAt" TIMESTAMP(3) NOT NULL,
  "consentWithdrawnAt" TIMESTAMP(3),
  "dataset" "KpHistoricalKundaliDataset" NOT NULL DEFAULT 'PENDING_REVIEW',
  "submittedByUserId" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewNotes" VARCHAR(2000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "KpHistoricalKundaliRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KpHistoricalKundaliRecord_birth_hash_check"
    CHECK ("birthDataSha256" IS NULL OR "birthDataSha256" ~ '^[A-Fa-f0-9]{64}$'),
  CONSTRAINT "KpHistoricalKundaliRecord_reviewer_distinct_check"
    CHECK ("reviewedByUserId" IS NULL OR "reviewedByUserId" <> "submittedByUserId"),
  CONSTRAINT "KpHistoricalKundaliRecord_consent_check"
    CHECK (
      ("dataset" = 'WITHDRAWN' AND "consentStorage" = false AND "consentResearch" = false)
      OR ("consentStorage" = true AND "consentResearch" = true)
    ),
  CONSTRAINT "KpHistoricalKundaliRecord_review_state_check"
    CHECK (
      ("dataset" = 'PENDING_REVIEW' AND "reviewedByUserId" IS NULL AND "reviewedAt" IS NULL AND "reviewNotes" IS NULL)
      OR ("dataset" = 'WITHDRAWN')
      OR ("dataset" IN ('DEVELOPMENT', 'VALIDATION', 'REJECTED')
        AND "reviewedByUserId" IS NOT NULL AND "reviewedAt" IS NOT NULL
        AND "reviewNotes" IS NOT NULL AND length(btrim("reviewNotes")) BETWEEN 1 AND 2000)
    )
);

CREATE TABLE "KpHistoricalKundaliAuditLog" (
  "id" TEXT NOT NULL,
  "recordId" VARCHAR(80) NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" "KpHistoricalKundaliAuditAction" NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KpHistoricalKundaliAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "KpHistoricalKundaliRecord_recordId_key"
  ON "KpHistoricalKundaliRecord"("recordId");
CREATE UNIQUE INDEX "KpHistoricalKundaliRecord_personReferenceId_key"
  ON "KpHistoricalKundaliRecord"("personReferenceId");
CREATE UNIQUE INDEX "KpHistoricalKundaliRecord_birthDataSha256_key"
  ON "KpHistoricalKundaliRecord"("birthDataSha256");
CREATE INDEX "KpHistoricalKundaliRecord_dataset_submittedAt_idx"
  ON "KpHistoricalKundaliRecord"("dataset", "submittedAt");
CREATE INDEX "KpHistoricalKundaliRecord_submittedByUserId_submittedAt_idx"
  ON "KpHistoricalKundaliRecord"("submittedByUserId", "submittedAt");
CREATE INDEX "KpHistoricalKundaliRecord_reviewedByUserId_reviewedAt_idx"
  ON "KpHistoricalKundaliRecord"("reviewedByUserId", "reviewedAt");
CREATE INDEX "KpHistoricalKundaliAuditLog_recordId_createdAt_idx"
  ON "KpHistoricalKundaliAuditLog"("recordId", "createdAt");
CREATE INDEX "KpHistoricalKundaliAuditLog_actorUserId_createdAt_idx"
  ON "KpHistoricalKundaliAuditLog"("actorUserId", "createdAt");

ALTER TABLE "KpHistoricalKundaliRecord"
  ADD CONSTRAINT "KpHistoricalKundaliRecord_submittedByUserId_fkey"
  FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "KpHistoricalKundaliRecord_reviewedByUserId_fkey"
  FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "KpHistoricalKundaliAuditLog"
  ADD CONSTRAINT "KpHistoricalKundaliAuditLog_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "guardKpHistoricalKundaliAuditMutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'KP historical Kundali audit entries are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliAuditLog_append_only_trigger"
  BEFORE UPDATE OR DELETE ON "KpHistoricalKundaliAuditLog"
  FOR EACH ROW EXECUTE FUNCTION "guardKpHistoricalKundaliAuditMutation"();

CREATE FUNCTION "guardKpHistoricalKundaliAuditTruncate"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'KP historical Kundali audit entries cannot be truncated';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpHistoricalKundaliAuditLog_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpHistoricalKundaliAuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpHistoricalKundaliAuditTruncate"();
