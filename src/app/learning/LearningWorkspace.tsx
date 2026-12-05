"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import styles from "./learning.module.css";
import { summarizeLearningProgress } from "@/presentation/learning-progress";
import type { VisualDisplaySettings, VisualizationModuleId } from "@/presentation/visual-learning";

const VisualizationPreview = dynamic(() => import("./VisualizationPreview"));

type LearningChannel = {
  id: string;
  title: string;
  description: string | null;
  url: string;
};
type LearningLesson = {
  id: string;
  sourceType: "VIDEO" | "PLAYLIST";
  youtubeVideoId: string | null;
  youtubePlaylistId: string | null;
  title: string;
  description: string;
  learningObjectives: string[];
  topic: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  position: number;
  url: string;
  completedAt: string | null;
  lastViewedAt: string | null;
  channel: LearningChannel | null;
  visualizations: LearningVisualization[];
};
type LearningVisualization = {
  id: string;
  module: VisualizationModuleId;
  rendererKey: string;
  title: string;
  educationalDescription: string;
  learningExplanation: string;
  position: number;
  displaySettings: VisualDisplaySettings;
};
type LearningCourse = {
  id: string;
  slug: string;
  title: string;
  description: string;
  topic: string;
  lessons: LearningLesson[];
};
type LearningCatalog = { courses: LearningCourse[]; channels: LearningChannel[] };
type ProgressAction = "VIEWED" | "COMPLETED" | "REOPENED";

const videoIdPattern = /^[A-Za-z0-9_-]{11}$/;
const playlistIdPattern = /^[A-Za-z0-9_-]{10,80}$/;

function embedUrl(lesson: LearningLesson) {
  if (lesson.sourceType === "VIDEO" && lesson.youtubeVideoId && videoIdPattern.test(lesson.youtubeVideoId)) {
    return `https://www.youtube-nocookie.com/embed/${lesson.youtubeVideoId}`;
  }
  if (lesson.sourceType === "PLAYLIST" && lesson.youtubePlaylistId && playlistIdPattern.test(lesson.youtubePlaylistId)) {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${lesson.youtubePlaylistId}`;
  }
  return null;
}

export default function LearningWorkspace({ canManage }: { canManage: boolean }) {
  const s = styles;
  const [catalog, setCatalog] = useState<LearningCatalog | null>(null);
  const [courseId, setCourseId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("ALL");
  const [difficulty, setDifficulty] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progressError, setProgressError] = useState("");
  const [saving, setSaving] = useState(false);
  const [visualizationId, setVisualizationId] = useState("");

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/learning", { cache: "no-store" });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
          ? body.error : "Learning content could not be loaded.";
        throw new Error(message);
      }
      if (!body || typeof body !== "object" || !("courses" in body) || !Array.isArray(body.courses)
        || !("channels" in body) || !Array.isArray(body.channels)) {
        throw new Error("Learning catalog response was invalid.");
      }
      const data = body as LearningCatalog;
      setCatalog(data);
      setCourseId((current) => data.courses.some((course) => course.id === current) ? current : data.courses[0]?.id ?? "");
      setLessonId((current) => data.courses.some((course) => course.lessons.some((lesson) => lesson.id === current))
        ? current : data.courses[0]?.lessons[0]?.id ?? "");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Learning content could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadCatalog(); }, [loadCatalog]);

  const selectedCourse = catalog?.courses.find((course) => course.id === courseId) ?? null;
  const topics = useMemo(() => [...new Set((selectedCourse?.lessons ?? []).map((lesson) => lesson.topic))].sort(), [selectedCourse]);
  const filteredLessons = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return (selectedCourse?.lessons ?? []).filter((lesson) =>
      (!search || [lesson.title, lesson.description, lesson.topic, ...lesson.learningObjectives].some((value) => value.toLocaleLowerCase().includes(search)))
      && (topic === "ALL" || lesson.topic === topic)
      && (difficulty === "ALL" || lesson.difficulty === difficulty));
  }, [selectedCourse, query, topic, difficulty]);
  const selectedLesson = filteredLessons.find((lesson) => lesson.id === lessonId) ?? filteredLessons[0] ?? null;
  const activeVisualization = selectedLesson?.visualizations.find((item) => item.id === visualizationId)
    ?? selectedLesson?.visualizations[0]
    ?? null;
  const progress = summarizeLearningProgress(selectedCourse?.lessons ?? []);
  const totalLessons = progress.total;
  const completedLessons = progress.completed;
  const playerUrl = selectedLesson ? embedUrl(selectedLesson) : null;

  useEffect(() => {
    if (!selectedLesson) return;
    setLessonId(selectedLesson.id);
    const controller = new AbortController();
    fetch("/api/learning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "VIEWED", lessonId: selectedLesson.id }),
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
          ? body.error : "Learning progress could not be saved.";
        throw new Error(message);
      }
      setCatalog((current) => current && ({
        ...current,
        courses: current.courses.map((course) => ({
          ...course,
          lessons: course.lessons.map((lesson) => lesson.id === selectedLesson.id
            ? { ...lesson, lastViewedAt: new Date().toISOString() }
            : lesson),
        })),
      }));
      setProgressError("");
    }).catch((reason) => {
      if (!controller.signal.aborted) setProgressError(reason instanceof Error ? reason.message : "Learning progress could not be saved.");
    });
    return () => controller.abort();
  }, [selectedLesson?.id]);

  async function saveProgress(action: ProgressAction) {
    if (!selectedLesson) return;
    setSaving(true);
    setProgressError("");
    try {
      const response = await fetch("/api/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, lessonId: selectedLesson.id }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
          ? body.error : "Learning progress could not be saved.";
        throw new Error(message);
      }
      const completedAt = action === "COMPLETED" ? new Date().toISOString() : action === "REOPENED" ? null : selectedLesson.completedAt;
      setCatalog((current) => current && ({
        ...current,
        courses: current.courses.map((course) => ({
          ...course,
          lessons: course.lessons.map((lesson) => lesson.id === selectedLesson.id
            ? { ...lesson, completedAt, lastViewedAt: new Date().toISOString() }
            : lesson),
        })),
      }));
    } catch (reason) {
      setProgressError(reason instanceof Error ? reason.message : "Learning progress could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function continueLearning() {
    const lessons = catalog?.courses.flatMap((course) => course.lessons.map((lesson) => ({ course, lesson }))) ?? [];
    const next = lessons.filter(({ lesson }) => !lesson.completedAt)
      .sort((left, right) => (right.lesson.lastViewedAt ?? "").localeCompare(left.lesson.lastViewedAt ?? ""))[0]
      ?? lessons[0];
    if (next) {
      setCourseId(next.course.id);
      setLessonId(next.lesson.id);
    }
  }

  return (
    <main className={s.page}>
      <header className={s.header}>
        <Link className={s.brand} href="/dashboard">LIFE <span>LEARNING</span></Link>
        <nav aria-label="Learning navigation">
          <Link href="/dashboard">Dashboard</Link>
          {canManage && <Link href="/learning/manage">Manage content</Link>}
        </nav>
      </header>
      <div className={s.content}>
        <div className={s.heading}>
          <div><p className={s.eyebrow}>LEARN AT YOUR PACE</p><h1>YouTube Learning</h1>
            <p>Curated lessons open in the official YouTube player. LIFE stores links and learning progress, never video files.</p></div>
          <button className={s.secondaryButton} onClick={continueLearning} type="button" disabled={!catalog?.courses.length}>Continue learning</button>
        </div>
        {error && <p className={s.error} role="alert">{error}<button onClick={() => void loadCatalog()} type="button">Retry</button></p>}
        {progressError && <p className={s.notice} role="status">{progressError}</p>}
        {loading && <p className={s.state} aria-live="polite">Loading lessons…</p>}
        {!loading && !error && !catalog?.courses.length && <section className={s.empty}>
          <span aria-hidden="true">✦</span><h2>Courses are being prepared</h2><p>No published learning courses are available yet.</p>
        </section>}
        {catalog?.courses.length ? <>
          <section aria-label="Courses" className={s.courseGrid}>
            {catalog.courses.map((course) => {
              const done = course.lessons.filter((lesson) => Boolean(lesson.completedAt)).length;
              return <button aria-pressed={course.id === courseId} className={`${s.courseCard} ${course.id === courseId ? s.courseSelected : ""}`} key={course.id} onClick={() => {
                setCourseId(course.id);
                setLessonId(course.lessons[0]?.id ?? "");
                setTopic("ALL");
                setDifficulty("ALL");
              }} type="button">
                <small>{course.topic}</small><strong>{course.title}</strong><span>{course.description}</span>
                <b>{done} / {course.lessons.length} lessons complete</b>
              </button>;
            })}
          </section>
          {selectedCourse && <section className={s.workspace}>
            <aside className={s.lessonPanel}>
              <div className={s.panelHeading}><div><p className={s.eyebrow}>COURSE PROGRESS</p><h2>{selectedCourse.title}</h2></div>
                <strong>{completedLessons}/{totalLessons}</strong>
              </div>
              <div className={s.progressTrack} role="progressbar" aria-label="Course progress" aria-valuemin={0} aria-valuemax={totalLessons} aria-valuenow={completedLessons}>
                <span style={{ width: progress.completionRatio === null ? "0%" : `${progress.completionRatio * 100}%` }} />
              </div>
              <div className={s.filters}>
                <label>Search lessons<input onChange={(event) => setQuery(event.target.value)} placeholder="Title, topic, objective" value={query} /></label>
                <div><label>Topic<select onChange={(event) => setTopic(event.target.value)} value={topic}><option value="ALL">All topics</option>{topics.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
                  <label>Difficulty<select onChange={(event) => setDifficulty(event.target.value)} value={difficulty}><option value="ALL">All levels</option><option value="BEGINNER">Beginner</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option></select></label></div>
              </div>
              <ol className={s.lessonList}>
                {filteredLessons.map((lesson, index) => <li key={lesson.id}>
                  <button aria-current={lesson.id === selectedLesson?.id ? "true" : undefined} onClick={() => setLessonId(lesson.id)} type="button">
                    <span className={s.lessonNumber}>{lesson.completedAt ? "✓" : String(index + 1).padStart(2, "0")}</span>
                    <span><b>{lesson.title}</b><small>{lesson.topic} · {lesson.difficulty.toLowerCase()}</small></span>
                  </button>
                </li>)}
                {!filteredLessons.length && <li className={s.emptyLessons}>No lessons match these filters.</li>}
              </ol>
            </aside>
            <section className={s.lessonView} aria-live="polite">
              {selectedLesson ? <>
                <div className={s.playerFrame}>
                  {playerUrl
                    ? <iframe title={`YouTube lesson: ${selectedLesson.title}`} src={playerUrl} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
                    : <div className={s.playerFallback}>This YouTube source cannot be embedded. Open it on YouTube below.</div>}
                </div>
                <div className={s.lessonDetails}>
                  <div><p className={s.eyebrow}>{selectedLesson.topic} · {selectedLesson.difficulty}</p><h2>{selectedLesson.title}</h2></div>
                  <button disabled={saving} onClick={() => void saveProgress(selectedLesson.completedAt ? "REOPENED" : "COMPLETED")} type="button">
                    {saving ? "Saving…" : selectedLesson.completedAt ? "Mark as not complete" : "Mark lesson complete"}
                  </button>
                </div>
                <p className={s.description}>{selectedLesson.description}</p>
                {selectedLesson.learningObjectives.length > 0 && <section className={s.objectives}><h3>Learning objectives</h3><ul>{selectedLesson.learningObjectives.map((objective) => <li key={objective}>{objective}</li>)}</ul></section>}
                {selectedLesson.visualizations.length > 0 && <section className={s.visualLessons}>
                  <div className={s.sectionHeading}><p className={s.eyebrow}>VISUAL LEARNING</p><h2>Lesson diagrams</h2></div>
                  {selectedLesson.visualizations.length > 1 && <nav aria-label="Lesson diagrams" className={s.visualLessonNav}>
                    {selectedLesson.visualizations.map((visualization) => <button aria-pressed={visualization.id === activeVisualization?.id} key={visualization.id} onClick={() => setVisualizationId(visualization.id)} type="button">{visualization.title}</button>)}
                  </nav>}
                  {activeVisualization && <article className={s.visualLesson} key={activeVisualization.id}>
                    <p>{activeVisualization.learningExplanation}</p>
                    <VisualizationPreview rendererKey={activeVisualization.rendererKey} title={activeVisualization.title} settings={activeVisualization.displaySettings} />
                    <small>{activeVisualization.educationalDescription}</small>
                  </article>}
                </section>}
                {selectedLesson.channel && <p className={s.channelAttribution}>From <a href={selectedLesson.channel.url} target="_blank" rel="noopener noreferrer">{selectedLesson.channel.title}</a></p>}
                <a className={s.youtubeLink} href={selectedLesson.url} target="_blank" rel="noopener noreferrer">Open on YouTube ↗</a>
              </> : <div className={s.emptyLessons}>Choose a lesson to begin.</div>}
            </section>
          </section>}
          {catalog && catalog.channels.length > 0 && <section className={s.channels}>
            <div className={s.sectionHeading}><p className={s.eyebrow}>MORE FROM OUR SOURCES</p><h2>YouTube channels</h2></div>
            <div className={s.channelGrid}>{catalog.channels.map((channel) => <article className={s.channelCard} key={channel.id}>
              <span aria-hidden="true">◉</span><div><h3>{channel.title}</h3><p>{channel.description || "Curated learning resources from this channel."}</p></div>
              <a href={channel.url} target="_blank" rel="noopener noreferrer">Visit channel ↗</a>
            </article>)}</div>
          </section>}
          <p className={s.dataNote}>Course progress reflects lessons you mark complete. YouTube playback restrictions are controlled by YouTube; use “Open on YouTube” when embedding is unavailable.</p>
        </> : null}
      </div>
    </main>
  );
}
