export function summarizeLearningProgress(lessons: readonly { completedAt: Date | string | null }[]) {
  const completed = lessons.filter((lesson) => lesson.completedAt !== null).length;
  return {
    total: lessons.length,
    completed,
    remaining: lessons.length - completed,
    completionRatio: lessons.length ? completed / lessons.length : null,
  };
}
