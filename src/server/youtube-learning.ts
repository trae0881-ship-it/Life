import { LearningInputError, parseYouTubeUrl } from "../presentation/youtube-url.ts";
export { LearningInputError, parseYouTubeUrl, youtubeChannelUrl, youtubeSourceUrl } from "../presentation/youtube-url.ts";
export type { YouTubeSource } from "../presentation/youtube-url.ts";

export type LearningDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
export type LearningCourseStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type LearningProgressAction = "VIEWED" | "COMPLETED" | "REOPENED";

const DIFFICULTIES = new Set<LearningDifficulty>(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
const COURSE_STATUSES = new Set<LearningCourseStatus>(["DRAFT", "PUBLISHED", "ARCHIVED"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function boundedText(value: unknown, label: string, maximum: number, required = true): string {
  if (typeof value !== "string") {
    if (!required && (value === null || value === undefined)) return "";
    throw new LearningInputError(`${label} must be text.`);
  }
  const text = value.trim();
  if ((!text && required) || text.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    throw new LearningInputError(`${label} must be ${required ? "non-empty and " : ""}at most ${maximum} characters.`);
  }
  return text;
}

function optionalId(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  return boundedText(value, label, 80);
}

export function parseLearningCourse(value: unknown) {
  if (!isRecord(value)) throw new LearningInputError("Course details are required.");
  const status = value.status;
  if (typeof status !== "string" || !COURSE_STATUSES.has(status as LearningCourseStatus)) {
    throw new LearningInputError("Choose a valid course status.");
  }
  const slug = boundedText(value.slug, "Course slug", 100);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new LearningInputError("Course slug must use lowercase letters, numbers, and single hyphens.");
  }
  return {
    id: optionalId(value.id, "Course ID"),
    slug,
    title: boundedText(value.title, "Course title", 160),
    description: boundedText(value.description, "Course description", 5000),
    topic: boundedText(value.topic, "Course topic", 100),
    status: status as LearningCourseStatus,
  };
}

export function parseLearningChannel(value: unknown) {
  if (!isRecord(value)) throw new LearningInputError("Channel details are required.");
  const source = parseYouTubeUrl(value.url);
  if (source.kind !== "CHANNEL") throw new LearningInputError("Use a YouTube channel URL for a channel card.");
  if (typeof value.enabled !== "boolean") throw new LearningInputError("Channel enabled state is required.");
  return {
    id: optionalId(value.id, "Channel ID"),
    youtubeChannelId: source.channelId,
    handle: source.handle,
    title: boundedText(value.title, "Channel title", 160),
    description: boundedText(value.description, "Channel description", 2000, false) || null,
    enabled: value.enabled,
  };
}

export function parseLearningLesson(value: unknown) {
  if (!isRecord(value)) throw new LearningInputError("Lesson details are required.");
  const source = parseYouTubeUrl(value.url);
  if (source.kind === "CHANNEL") throw new LearningInputError("Lessons must use a video or playlist URL.");
  if (typeof value.enabled !== "boolean") throw new LearningInputError("Lesson enabled state is required.");
  const difficulty = value.difficulty;
  if (typeof difficulty !== "string" || !DIFFICULTIES.has(difficulty as LearningDifficulty)) {
    throw new LearningInputError("Choose a valid lesson difficulty.");
  }
  const position = value.position;
  if (!Number.isSafeInteger(position) || (position as number) < 0 || (position as number) > 9999) {
    throw new LearningInputError("Lesson order must be a whole number from 0 to 9999.");
  }
  const rawObjectives = typeof value.learningObjectives === "string"
    ? value.learningObjectives.split(/\r?\n/)
    : value.learningObjectives;
  if (!Array.isArray(rawObjectives) || rawObjectives.length > 20
    || rawObjectives.some((objective) => typeof objective !== "string" || objective.trim().length > 160)) {
    throw new LearningInputError("Provide up to 20 learning objectives, each no longer than 160 characters.");
  }
  const learningObjectives = rawObjectives.map((objective) => objective.trim()).filter(Boolean);
  return {
    id: optionalId(value.id, "Lesson ID"),
    courseId: boundedText(value.courseId, "Course ID", 80),
    channelId: optionalId(value.channelId, "Channel ID"),
    sourceType: source.kind,
    youtubeVideoId: source.kind === "VIDEO" ? source.videoId : null,
    youtubePlaylistId: source.kind === "PLAYLIST" ? source.playlistId : null,
    title: boundedText(value.title, "Lesson title", 160),
    description: boundedText(value.description, "Lesson description", 5000),
    learningObjectives,
    topic: boundedText(value.topic, "Lesson topic", 100),
    difficulty: difficulty as LearningDifficulty,
    position: position as number,
    enabled: value.enabled,
  };
}

