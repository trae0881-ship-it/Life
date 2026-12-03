CREATE TYPE "KpReferenceSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "KpReferenceReviewAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

CREATE TABLE "KpReferenceSubmission" (
  "id" TEXT NOT NULL,
  "profileId" VARCHAR(120) NOT NULL,
  "payload" JSONB NOT NULL,
  "payloadSha256" VARCHAR(64) NOT NULL,
  "sourceMetadata" JSONB NOT NULL,
  "sourceEvidenceChecksum" VARCHAR(64) NOT NULL,
  "status" "KpReferenceSubmissionStatus" NOT NULL DEFAULT 'PENDING',
  "submittedByUserId" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewRequestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewNotes" TEXT,
  "approvedFixture" JSONB,
  CONSTRAINT "KpReferenceSubmission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "KpReferenceSubmission_sha256_format_check"
    CHECK ("payloadSha256" ~ '^[A-Fa-f0-9]{64}$' AND "sourceEvidenceChecksum" ~ '^[A-Fa-f0-9]{64}$'),
  CONSTRAINT "KpReferenceSubmission_reviewer_distinct_check"
    CHECK ("reviewedByUserId" IS NULL OR "reviewedByUserId" <> "submittedByUserId"),
  CONSTRAINT "KpReferenceSubmission_review_state_check"
    CHECK (
      ("status" = 'PENDING' AND "reviewedByUserId" IS NULL AND "reviewedAt" IS NULL AND "reviewNotes" IS NULL AND "approvedFixture" IS NULL)
      OR ("status" = 'APPROVED' AND "reviewedByUserId" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "reviewNotes" IS NOT NULL AND "approvedFixture" IS NOT NULL)
      OR ("status" = 'REJECTED' AND "reviewedByUserId" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "reviewNotes" IS NOT NULL AND "approvedFixture" IS NULL)
    )
);

CREATE TABLE "KpReferenceReviewAudit" (
  "id" TEXT NOT NULL,
  "submissionId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" "KpReferenceReviewAction" NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "KpReferenceReviewAudit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "KpReferenceSubmission_profileId_payloadSha256_key"
  ON "KpReferenceSubmission"("profileId", "payloadSha256");
CREATE INDEX "KpReferenceSubmission_status_reviewRequestedAt_idx"
  ON "KpReferenceSubmission"("status", "reviewRequestedAt");
CREATE INDEX "KpReferenceSubmission_submittedByUserId_submittedAt_idx"
  ON "KpReferenceSubmission"("submittedByUserId", "submittedAt");
CREATE INDEX "KpReferenceSubmission_reviewedByUserId_reviewedAt_idx"
  ON "KpReferenceSubmission"("reviewedByUserId", "reviewedAt");
CREATE INDEX "KpReferenceReviewAudit_submissionId_createdAt_idx"
  ON "KpReferenceReviewAudit"("submissionId", "createdAt");
CREATE INDEX "KpReferenceReviewAudit_actorUserId_createdAt_idx"
  ON "KpReferenceReviewAudit"("actorUserId", "createdAt");

ALTER TABLE "KpReferenceSubmission"
  ADD CONSTRAINT "KpReferenceSubmission_submittedByUserId_fkey"
  FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "KpReferenceSubmission_reviewedByUserId_fkey"
  FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "KpReferenceReviewAudit"
  ADD CONSTRAINT "KpReferenceReviewAudit_submissionId_fkey"
  FOREIGN KEY ("submissionId") REFERENCES "KpReferenceSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "KpReferenceReviewAudit_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "guardKpReferenceSubmissionMutation"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'KP reference submissions cannot be deleted';
  END IF;
  IF OLD."id" IS DISTINCT FROM NEW."id"
    OR OLD."profileId" IS DISTINCT FROM NEW."profileId"
    OR OLD."payload" IS DISTINCT FROM NEW."payload"
    OR OLD."payloadSha256" IS DISTINCT FROM NEW."payloadSha256"
    OR OLD."sourceMetadata" IS DISTINCT FROM NEW."sourceMetadata"
    OR OLD."sourceEvidenceChecksum" IS DISTINCT FROM NEW."sourceEvidenceChecksum"
    OR OLD."submittedByUserId" IS DISTINCT FROM NEW."submittedByUserId"
    OR OLD."submittedAt" IS DISTINCT FROM NEW."submittedAt"
    OR OLD."reviewRequestedAt" IS DISTINCT FROM NEW."reviewRequestedAt" THEN
    RAISE EXCEPTION 'KP reference submission evidence is immutable';
  END IF;
  IF OLD."status" <> 'PENDING' OR NEW."status" NOT IN ('APPROVED', 'REJECTED') THEN
    RAISE EXCEPTION 'KP reference submissions allow only one pending-to-final review transition';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpReferenceSubmission_immutable_evidence_trigger"
  BEFORE UPDATE OR DELETE ON "KpReferenceSubmission"
  FOR EACH ROW EXECUTE FUNCTION "guardKpReferenceSubmissionMutation"();

CREATE FUNCTION "guardKpReferenceReviewAuditMutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'KP reference review audit entries are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "KpReferenceReviewAudit_append_only_trigger"
  BEFORE UPDATE OR DELETE ON "KpReferenceReviewAudit"
  FOR EACH ROW EXECUTE FUNCTION "guardKpReferenceReviewAuditMutation"();
