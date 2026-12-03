CREATE TYPE "KpEventSubmissionDataset" AS ENUM ('DEVELOPMENT', 'VALIDATION');
CREATE TYPE "KpEventSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "KpEventReviewAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

CREATE TABLE "KpEventSubmission" (
  "id" TEXT NOT NULL,
  "dataset" "KpEventSubmissionDataset" NOT NULL,
  "eventId" VARCHAR(240) NOT NULL,
  "profileId" VARCHAR(120) NOT NULL,
  "payload" JSONB NOT NULL,
  "payloadSha256" VARCHAR(64) NOT NULL,
  "birthEvidenceMetadata" JSONB NOT NULL,
  "eventEvidenceMetadata" JSONB NOT NULL,
  "birthEvidenceChecksum" VARCHAR(64) NOT NULL,
  "eventEvidenceChecksum" VARCHAR(64) NOT NULL,
  "status" "KpEventSubmissionStatus" NOT NULL DEFAULT 'PENDING',
  "submittedByUserId" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewRequestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "birthReviewNotes" TEXT,
  "eventReviewNotes" TEXT,
  "approvedEvent" JSONB,
  CONSTRAINT "KpEventSubmission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KpEventSubmission_sha256_format_check"
    CHECK (
      "payloadSha256" ~ '^[A-Fa-f0-9]{64}$'
      AND "birthEvidenceChecksum" ~ '^[A-Fa-f0-9]{64}$'
      AND "eventEvidenceChecksum" ~ '^[A-Fa-f0-9]{64}$'
    ),
  CONSTRAINT "KpEventSubmission_reviewer_distinct_check"
    CHECK ("reviewedByUserId" IS NULL OR "reviewedByUserId" <> "submittedByUserId"),
  CONSTRAINT "KpEventSubmission_review_state_check"
    CHECK (
      ("status" = 'PENDING' AND "reviewedByUserId" IS NULL AND "reviewedAt" IS NULL
        AND "birthReviewNotes" IS NULL AND "eventReviewNotes" IS NULL AND "approvedEvent" IS NULL)
      OR ("status" = 'APPROVED' AND "reviewedByUserId" IS NOT NULL AND "reviewedAt" IS NOT NULL
        AND "birthReviewNotes" IS NOT NULL AND length(btrim("birthReviewNotes")) BETWEEN 1 AND 2000
        AND "eventReviewNotes" IS NOT NULL AND length(btrim("eventReviewNotes")) BETWEEN 1 AND 2000 AND "approvedEvent" IS NOT NULL)
      OR ("status" = 'REJECTED' AND "reviewedByUserId" IS NOT NULL AND "reviewedAt" IS NOT NULL
        AND "birthReviewNotes" IS NOT NULL AND length(btrim("birthReviewNotes")) BETWEEN 1 AND 2000
        AND "eventReviewNotes" IS NOT NULL AND length(btrim("eventReviewNotes")) BETWEEN 1 AND 2000 AND "approvedEvent" IS NULL)
    )
);

CREATE TABLE "KpEventReviewAudit" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" "KpEventReviewAction" NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KpEventReviewAudit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "KpEventSubmission_dataset_eventId_key"
  ON "KpEventSubmission"("dataset", "eventId");
CREATE INDEX "KpEventSubmission_status_reviewRequestedAt_idx"
  ON "KpEventSubmission"("status", "reviewRequestedAt");
CREATE INDEX "KpEventSubmission_dataset_status_reviewRequestedAt_idx"
  ON "KpEventSubmission"("dataset", "status", "reviewRequestedAt");
CREATE INDEX "KpEventSubmission_submittedByUserId_submittedAt_idx"
  ON "KpEventSubmission"("submittedByUserId", "submittedAt");
CREATE INDEX "KpEventSubmission_reviewedByUserId_reviewedAt_idx"
  ON "KpEventSubmission"("reviewedByUserId", "reviewedAt");
CREATE INDEX "KpEventReviewAudit_submissionId_createdAt_idx"
  ON "KpEventReviewAudit"("submissionId", "createdAt");
CREATE INDEX "KpEventReviewAudit_actorUserId_createdAt_idx"
  ON "KpEventReviewAudit"("actorUserId", "createdAt");

ALTER TABLE "KpEventSubmission"
  ADD CONSTRAINT "KpEventSubmission_submittedByUserId_fkey"
  FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "KpEventSubmission_reviewedByUserId_fkey"
  FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "KpEventReviewAudit"
  ADD CONSTRAINT "KpEventReviewAudit_submissionId_fkey"
  FOREIGN KEY ("submissionId") REFERENCES "KpEventSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "KpEventReviewAudit_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "guardKpEventSubmissionMutation"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'KP event submissions cannot be deleted';
  END IF;
  IF OLD."id" IS DISTINCT FROM NEW."id"
    OR OLD."dataset" IS DISTINCT FROM NEW."dataset"
    OR OLD."eventId" IS DISTINCT FROM NEW."eventId"
    OR OLD."profileId" IS DISTINCT FROM NEW."profileId"
    OR OLD."payload" IS DISTINCT FROM NEW."payload"
    OR OLD."payloadSha256" IS DISTINCT FROM NEW."payloadSha256"
    OR OLD."birthEvidenceMetadata" IS DISTINCT FROM NEW."birthEvidenceMetadata"
    OR OLD."eventEvidenceMetadata" IS DISTINCT FROM NEW."eventEvidenceMetadata"
    OR OLD."birthEvidenceChecksum" IS DISTINCT FROM NEW."birthEvidenceChecksum"
    OR OLD."eventEvidenceChecksum" IS DISTINCT FROM NEW."eventEvidenceChecksum"
    OR OLD."submittedByUserId" IS DISTINCT FROM NEW."submittedByUserId"
    OR OLD."submittedAt" IS DISTINCT FROM NEW."submittedAt"
    OR OLD."reviewRequestedAt" IS DISTINCT FROM NEW."reviewRequestedAt" THEN
    RAISE EXCEPTION 'KP event submission evidence is immutable';
  END IF;
  IF OLD."status" <> 'PENDING' OR NEW."status" NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'KP event submissions allow only one pending-to-final review transition';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpEventSubmission_immutable_evidence_trigger"
  BEFORE UPDATE OR DELETE ON "KpEventSubmission"
  FOR EACH ROW EXECUTE FUNCTION "guardKpEventSubmissionMutation"();

CREATE FUNCTION "guardKpEventReviewAuditMutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'KP event review audit entries are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpEventReviewAudit_append_only_trigger"
  BEFORE UPDATE OR DELETE ON "KpEventReviewAudit"
  FOR EACH ROW EXECUTE FUNCTION "guardKpEventReviewAuditMutation"();

CREATE FUNCTION "guardKpEventEvidenceTruncate"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'KP event submissions and audit entries cannot be truncated';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpEventSubmission_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpEventSubmission"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpEventEvidenceTruncate"();

CREATE TRIGGER "KpEventReviewAudit_no_truncate_trigger"
  BEFORE TRUNCATE ON "KpEventReviewAudit"
  FOR EACH STATEMENT EXECUTE FUNCTION "guardKpEventEvidenceTruncate"();
