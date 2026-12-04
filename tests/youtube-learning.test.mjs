import test from "node:test";
import assert from "node:assert/strict";
import { parseLearningChannel, parseLearningCourse, parseLearningLesson, parseYouTubeUrl } from "../src/server/youtube-learning.ts";
import { summarizeLearningProgress } from "../src/presentation/learning-progress.ts";
import { handleLearningProgressRequest } from "../src/server/learning-progress-handler.ts";
import { handleCalculationAudit } from "../src/server/calculation-audit-handler.ts";

test("YouTube URL parser accepts the supported video, playlist, and channel URL forms", () => {
  const video = parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share");
  assert.equal(video.kind, "VIDEO");
  assert.equal(video.videoId, "dQw4w9WgXcQ");
  assert.equal(video.embedUrl, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  assert.equal(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ").kind, "VIDEO");

  const playlist = parseYouTubeUrl("https://youtube.com/playlist?list=PLabcdefghij");
  assert.equal(playlist.kind, "PLAYLIST");
  assert.equal(playlist.embedUrl, "https://www.youtube-nocookie.com/embed/videoseries?list=PLabcdefghij");

  const handle = parseYouTubeUrl("https://youtube.com/@kp.learning");
  assert.equal(handle.kind, "CHANNEL");
  assert.equal(handle.handle, "kp.learning");
  const channelId = `UC${"a".repeat(22)}`;
  assert.equal(parseYouTubeUrl(`https://youtube.com/channel/${channelId}`).channelId, channelId);
});

test("YouTube URL parser rejects non-YouTube origins, insecure links, unsupported paths, and malformed IDs", () => {
  for (const url of [
    "http://youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/embed/dQw4w9WgXcQ",
    "https://youtube.com/watch?v=short",
    "https://youtu.be/dQw4w9WgXcQ/extra",
    "https://youtube.com/playlist?list=short",
  ]) {
    assert.throws(() => parseYouTubeUrl(url), /YouTube|youtube/i, url);
  }
});

test("learning input parsing keeps channel cards separate from embedded video and playlist lessons", () => {
  const channel = parseLearningChannel({
    url: "https://youtube.com/@kp.learning",
    title: "KP Learning",
    description: "Public channel",
    enabled: true,
  });
  assert.equal(channel.handle, "kp.learning");
  assert.throws(() => parseLearningChannel({
    url: "https://youtube.com/watch?v=dQw4w9WgXcQ",
    title: "Not a channel",
    enabled: true,
  }), /channel URL/);

  const lesson = parseLearningLesson({
    courseId: "course-1",
    url: "https://youtube.com/playlist?list=PLabcdefghij",
    title: "Planetary significators",
    description: "An introductory lesson",
    learningObjectives: "Understand house occupation\nCompare star lord evidence",
    topic: "KP",
    difficulty: "BEGINNER",
    position: 0,
    enabled: true,
  });
  assert.equal(lesson.sourceType, "PLAYLIST");
  assert.equal(lesson.youtubeVideoId, null);
  assert.equal(lesson.youtubePlaylistId, "PLabcdefghij");
  assert.equal(lesson.learningObjectives.length, 2);
  assert.throws(() => parseLearningLesson({
    courseId: "course-1",
    url: "https://youtube.com/watch?v=dQw4w9WgXcQ",
    title: "Missing enabled state",
    description: "Invalid",
    learningObjectives: [],
    topic: "KP",
    difficulty: "BEGINNER",
    position: 0,
  }), /enabled state/);
  assert.throws(() => parseLearningLesson({
    courseId: "course-1",
    url: "https://youtube.com/@kp.learning",
    title: "Channel link",
    description: "Not a lesson",
    learningObjectives: [],
    topic: "KP",
    difficulty: "BEGINNER",
    position: 0,
  }), /video or playlist/);
});

test("course validation rejects unsafe slugs and invalid publication states", () => {
  const course = parseLearningCourse({
    slug: "kp-foundations",
    title: "KP Foundations",
    description: "An introductory course",
    topic: "KP",
    status: "DRAFT",
  });
  assert.equal(course.status, "DRAFT");
  assert.throws(() => parseLearningCourse({
    slug: "../kp",
    title: "Unsafe",
    description: "Invalid",
    topic: "KP",
    status: "PUBLISHED",
  }), /slug/);
});

test("learning progress reports real completion counts and no completion ratio for an empty course", () => {
  assert.deepEqual(summarizeLearningProgress([]), {
    total: 0,
    completed: 0,
    remaining: 0,
    completionRatio: null,
  });
  assert.deepEqual(summarizeLearningProgress([
    { completedAt: "2026-01-01T00:00:00.000Z" },
    { completedAt: null },
    { completedAt: null },
  ]), {
    total: 3,
    completed: 1,
    remaining: 2,
    completionRatio: 1 / 3,
  });
});

function requestWithBody(body) {
  return new Request("https://life.example/api/learning", {
    method: "POST",
    headers: { Origin: "https://life.example", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("learning progress requires an authenticated role and takes user identity from the session", async () => {
  let saved;
  const response = await handleLearningProgressRequest(requestWithBody({
    action: "COMPLETED",
    lessonId: "lesson-1",
    userId: "attacker-selected-user",
  }), {
    isSameOrigin() { return true; },
    async authorize(_request, roles) {
      assert.deepEqual(roles, ["USER", "DEVELOPER", "ADMIN", "SUPER_ADMIN"]);
      return { status: 200, user: { id: "session-user" } };
    },
    async saveProgress(userId, lessonId, action) {
      saved = { userId, lessonId, action };
      return true;
    },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(saved, { userId: "session-user", lessonId: "lesson-1", action: "COMPLETED" });
});

test("learning progress does not save when authorization fails or a lesson is unpublished", async () => {
  let saveCalls = 0;
  const invalidOrigin = await handleLearningProgressRequest(requestWithBody({ action: "COMPLETED", lessonId: "lesson-1" }), {
    isSameOrigin() { return false; },
    async authorize() { return { status: 200, user: { id: "student" } }; },
    async saveProgress() { saveCalls++; return true; },
  });
  assert.equal(invalidOrigin.status, 403);

  const forbidden = await handleLearningProgressRequest(requestWithBody({ action: "COMPLETED", lessonId: "lesson-1" }), {
    isSameOrigin() { return true; },
    async authorize() { return { status: 403, user: { id: "admin" } }; },
    async saveProgress() { saveCalls++; return true; },
  });
  assert.equal(forbidden.status, 403);

  const unavailable = await handleLearningProgressRequest(requestWithBody({ action: "COMPLETED", lessonId: "lesson-1" }), {
    isSameOrigin() { return true; },
    async authorize() { return { status: 200, user: { id: "student" } }; },
    async saveProgress() { saveCalls++; return false; },
  });
  assert.equal(unavailable.status, 404);
  assert.equal(saveCalls, 1);
});

test("calculation audit endpoint returns no fixture data to non-Super-Admins", async () => {
  let reportCalls = 0;
  const response = await handleCalculationAudit(new Request("https://life.example/api/super-admin/calculation-audit"), {
    async authorize(_request, roles) {
      assert.deepEqual(roles, ["SUPER_ADMIN"]);
      return { status: 403, user: { id: "admin" } };
    },
    async loadReport() { reportCalls++; return { status: "PARTIAL" }; },
  });
  assert.equal(response.status, 403);
  assert.equal(reportCalls, 0);
});
