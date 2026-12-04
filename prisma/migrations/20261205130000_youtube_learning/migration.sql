CREATE TYPE "LearningCourseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "LearningDifficulty" AS ENUM ('BEGINNER', 'INTERMEDIATE', 'ADVANCED');
CREATE TYPE "LearningLessonSource" AS ENUM ('VIDEO', 'PLAYLIST');

CREATE TABLE "LearningCourse" (
  "id" TEXT NOT NULL,
  "slug" VARCHAR(100) NOT NULL,
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT NOT NULL,
  "topic" VARCHAR(100) NOT NULL,
  "status" "LearningCourseStatus" NOT NULL DEFAULT 'DRAFT',
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LearningCourse_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "YouTubeChannel" (
  "id" TEXT NOT NULL,
  "youtubeChannelId" VARCHAR(24),
  "handle" VARCHAR(30),
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "createdByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "YouTubeChannel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "YouTubeChannel_identifier_check" CHECK (
    ("youtubeChannelId" IS NOT NULL AND "handle" IS NULL
      AND "youtubeChannelId" ~ '^UC[A-Za-z0-9_-]{22}$')
    OR ("youtubeChannelId" IS NULL AND "handle" IS NOT NULL
      AND "handle" ~ '^[A-Za-z0-9._-]{3,30}$')
  )
);

CREATE TABLE "LearningLesson" (
  "id" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "channelId" TEXT,
  "sourceType" "LearningLessonSource" NOT NULL,
  "youtubeVideoId" VARCHAR(11),
  "youtubePlaylistId" VARCHAR(80),
  "title" VARCHAR(160) NOT NULL,
  "description" TEXT NOT NULL,
  "learningObjectives" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "topic" VARCHAR(100) NOT NULL,
  "difficulty" "LearningDifficulty" NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "createdByUserId" TEXT NOT NULL,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LearningLesson_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LearningLesson_source_check" CHECK (
    ("sourceType" = 'VIDEO' AND "youtubeVideoId" IS NOT NULL
      AND "youtubeVideoId" ~ '^[A-Za-z0-9_-]{11}$'
      AND "youtubePlaylistId" IS NULL)
    OR ("sourceType" = 'PLAYLIST' AND "youtubePlaylistId" IS NOT NULL
      AND "youtubePlaylistId" ~ '^[A-Za-z0-9_-]{10,80}$'
      AND "youtubeVideoId" IS NULL)
  ),
  CONSTRAINT "LearningLesson_position_check" CHECK ("position" >= 0)
);

CREATE TABLE "LearningProgress" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "lastViewedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LearningProgress_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LearningCourse_slug_key" ON "LearningCourse"("slug");
CREATE INDEX "LearningCourse_status_updatedAt_idx" ON "LearningCourse"("status", "updatedAt");
CREATE INDEX "LearningCourse_createdByUserId_idx" ON "LearningCourse"("createdByUserId");
CREATE INDEX "LearningCourse_updatedByUserId_idx" ON "LearningCourse"("updatedByUserId");

CREATE UNIQUE INDEX "YouTubeChannel_youtubeChannelId_key" ON "YouTubeChannel"("youtubeChannelId");
CREATE UNIQUE INDEX "YouTubeChannel_handle_key" ON "YouTubeChannel"("handle");
CREATE INDEX "YouTubeChannel_enabled_title_idx" ON "YouTubeChannel"("enabled", "title");
CREATE INDEX "YouTubeChannel_createdByUserId_idx" ON "YouTubeChannel"("createdByUserId");

CREATE UNIQUE INDEX "LearningLesson_courseId_youtubeVideoId_key" ON "LearningLesson"("courseId", "youtubeVideoId");
CREATE UNIQUE INDEX "LearningLesson_courseId_youtubePlaylistId_key" ON "LearningLesson"("courseId", "youtubePlaylistId");
CREATE INDEX "LearningLesson_courseId_enabled_position_idx" ON "LearningLesson"("courseId", "enabled", "position");
CREATE INDEX "LearningLesson_channelId_idx" ON "LearningLesson"("channelId");
CREATE INDEX "LearningLesson_topic_difficulty_idx" ON "LearningLesson"("topic", "difficulty");
CREATE INDEX "LearningLesson_createdByUserId_idx" ON "LearningLesson"("createdByUserId");
CREATE INDEX "LearningLesson_updatedByUserId_idx" ON "LearningLesson"("updatedByUserId");

CREATE UNIQUE INDEX "LearningProgress_userId_lessonId_key" ON "LearningProgress"("userId", "lessonId");
CREATE INDEX "LearningProgress_userId_updatedAt_idx" ON "LearningProgress"("userId", "updatedAt");
CREATE INDEX "LearningProgress_lessonId_idx" ON "LearningProgress"("lessonId");

ALTER TABLE "LearningCourse"
  ADD CONSTRAINT "LearningCourse_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningCourse_updatedByUserId_fkey"
  FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "YouTubeChannel"
  ADD CONSTRAINT "YouTubeChannel_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LearningLesson"
  ADD CONSTRAINT "LearningLesson_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "LearningCourse"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningLesson_channelId_fkey"
  FOREIGN KEY ("channelId") REFERENCES "YouTubeChannel"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningLesson_createdByUserId_fkey"
  FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningLesson_updatedByUserId_fkey"
  FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LearningProgress"
  ADD CONSTRAINT "LearningProgress_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "LearningProgress_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "LearningLesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "LearningProgress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LearningProgress" FORCE ROW LEVEL SECURITY;
CREATE POLICY "LearningProgress_owner_select"
  ON "LearningProgress" FOR SELECT
  USING ("userId" = current_setting('life.user_id', true));
CREATE POLICY "LearningProgress_owner_insert"
  ON "LearningProgress" FOR INSERT
  WITH CHECK ("userId" = current_setting('life.user_id', true));
CREATE POLICY "LearningProgress_owner_update"
  ON "LearningProgress" FOR UPDATE
  USING ("userId" = current_setting('life.user_id', true))
  WITH CHECK ("userId" = current_setting('life.user_id', true));
