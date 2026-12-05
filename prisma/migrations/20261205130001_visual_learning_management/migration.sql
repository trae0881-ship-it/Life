CREATE TYPE "VisualizationModule" AS ENUM (
  'VEDIC_CHART',
  'KP_GRAPH',
  'NUMEROLOGY',
  'PALMISTRY',
  'TAROT',
  'LEARNING_GRAPH',
  'REPORT_VISUALIZATION'
);

CREATE TYPE "VisualizationTemplateStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

CREATE TABLE "VisualLearningModuleSetting" (
  "module" "VisualizationModule" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "visualizationStates" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "displaySettings" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "defaultVisualizationType" VARCHAR(60),
  "updatedByUserId" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VisualLearningModuleSetting_pkey" PRIMARY KEY ("module")
);

CREATE TABLE "VisualizationTemplate" (
  "id" TEXT NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "module" "VisualizationModule" NOT NULL,
  "category" VARCHAR(80) NOT NULL,
  "rendererKey" VARCHAR(60) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "educationalDescription" TEXT NOT NULL,
  "displaySettings" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status" "VisualizationTemplateStatus" NOT NULL DEFAULT 'DRAFT',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "VisualizationTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VisualizationTemplateRevision" (
  "id" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "action" VARCHAR(30) NOT NULL,
  "snapshot" JSONB NOT NULL,
  "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VisualizationTemplateRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LearningLessonVisualization" (
  "lessonId" TEXT NOT NULL,
  "templateId" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "learningExplanation" TEXT NOT NULL,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LearningLessonVisualization_pkey" PRIMARY KEY ("lessonId", "templateId"),
  CONSTRAINT "LearningLessonVisualization_position_check" CHECK ("position" >= 0)
);

CREATE TABLE "VisualLearningAuditLog" (
  "id" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "action" VARCHAR(40) NOT NULL,
  "targetType" VARCHAR(50) NOT NULL,
  "targetId" VARCHAR(100) NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "VisualLearningAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VisualizationTemplate_slug_key" ON "VisualizationTemplate"("slug");
CREATE INDEX "VisualizationTemplate_module_status_updatedAt_idx" ON "VisualizationTemplate"("module", "status", "updatedAt");
CREATE INDEX "VisualizationTemplate_category_module_idx" ON "VisualizationTemplate"("category", "module");
CREATE INDEX "VisualizationTemplate_updatedByUserId_idx" ON "VisualizationTemplate"("updatedByUserId");
CREATE UNIQUE INDEX "VisualizationTemplateRevision_templateId_version_key" ON "VisualizationTemplateRevision"("templateId", "version");
CREATE INDEX "VisualizationTemplateRevision_actorId_createdAt_idx" ON "VisualizationTemplateRevision"("actorId", "createdAt");
CREATE INDEX "LearningLessonVisualization_lessonId_position_idx" ON "LearningLessonVisualization"("lessonId", "position");
CREATE INDEX "LearningLessonVisualization_templateId_idx" ON "LearningLessonVisualization"("templateId");
CREATE INDEX "LearningLessonVisualization_updatedByUserId_idx" ON "LearningLessonVisualization"("updatedByUserId");
CREATE INDEX "VisualLearningAuditLog_actorUserId_createdAt_idx" ON "VisualLearningAuditLog"("actorUserId", "createdAt");
CREATE INDEX "VisualLearningAuditLog_targetType_targetId_createdAt_idx" ON "VisualLearningAuditLog"("targetType", "targetId", "createdAt");
CREATE INDEX "VisualLearningModuleSetting_updatedByUserId_idx" ON "VisualLearningModuleSetting"("updatedByUserId");

ALTER TABLE "VisualLearningModuleSetting"
  ADD CONSTRAINT "VisualLearningModuleSetting_updatedByUserId_fkey"
  FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VisualizationTemplate"
  ADD CONSTRAINT "VisualizationTemplate_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "VisualizationTemplate_updatedByUserId_fkey"
  FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VisualizationTemplateRevision"
  ADD CONSTRAINT "VisualizationTemplateRevision_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "VisualizationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "VisualizationTemplateRevision_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LearningLessonVisualization"
  ADD CONSTRAINT "LearningLessonVisualization_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "LearningLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningLessonVisualization_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "VisualizationTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningLessonVisualization_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningLessonVisualization_updatedByUserId_fkey"
  FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VisualLearningAuditLog"
  ADD CONSTRAINT "VisualLearningAuditLog_actorUserId_fkey"
  FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
