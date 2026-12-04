"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { parseYouTubeUrl } from "@/presentation/youtube-url";
import styles from "../learning.module.css";

type Course = {
  id: string;
  slug: string;
  title: string;
  description: string;
  topic: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  lessons: Lesson[];
};
type Channel = {
  id: string;
  title: string;
  description: string | null;
  url: string;
  enabled: boolean;
};
type Lesson = {
  id: string;
  courseId: string;
  channelId: string | null;
  sourceType: "VIDEO" | "PLAYLIST";
  youtubeVideoId: string | null;
  youtubePlaylistId: string | null;
  title: string;
  description: string;
  learningObjectives: string[];
  topic: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  position: number;
  enabled: boolean;
  url: string;
};
type ManagementData = { courses: Course[]; channels: Channel[] };
type Section = "courses" | "channels" | "lessons";

async function responseError(response: Response) {
  const body: unknown = await response.json().catch(() => null);
  return body && typeof body === "object" && "error" in body && typeof body.error === "string"
    ? body.error : `Request failed (HTTP ${response.status}).`;
}

export default function LearningManagement() {
  const [data, setData] = useState<ManagementData | null>(null);
  const [section, setSection] = useState<Section>("courses");
  const [courseEdit, setCourseEdit] = useState<Course | null>(null);
  const [channelEdit, setChannelEdit] = useState<Channel | null>(null);
  const [lessonEdit, setLessonEdit] = useState<Lesson | null>(null);
  const [lessonPreviewUrl, setLessonPreviewUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/learning", { cache: "no-store" });
      if (!response.ok) throw new Error(await responseError(response));
      const body: unknown = await response.json();
      if (!body || typeof body !== "object" || !("courses" in body) || !Array.isArray(body.courses)
        || !("channels" in body) || !Array.isArray(body.channels)) throw new Error("Learning management response was invalid.");
      setData(body as ManagementData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Learning content could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(action: string, value: Record<string, unknown>, key: string) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, [key]: value }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setNotice("Learning content saved.");
      setCourseEdit(null);
      setChannelEdit(null);
      setLessonEdit(null);
      setLessonPreviewUrl("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Learning content could not be saved.");
    } finally {
      setWorking(false);
    }
  }

  async function disable(action: string, id: string) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, id }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      setNotice("The item is no longer available to students. Its record was retained.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Learning content could not be disabled.");
    } finally {
      setWorking(false);
    }
  }

  function formValue(form: HTMLFormElement, name: string) {
    return new FormData(form).get(name);
  }

  function submitCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit("save-course", {
      id: courseEdit?.id,
      title: formValue(form, "title"),
      slug: formValue(form, "slug"),
      description: formValue(form, "description"),
      topic: formValue(form, "topic"),
      status: formValue(form, "status"),
    }, "course");
  }

  function submitChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit("save-channel", {
      id: channelEdit?.id,
      url: formValue(form, "url"),
      title: formValue(form, "title"),
      description: formValue(form, "description"),
      enabled: new FormData(form).get("enabled") === "on",
    }, "channel");
  }

  function submitLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit("save-lesson", {
      id: lessonEdit?.id,
      courseId: formValue(form, "courseId"),
      channelId: formValue(form, "channelId") || null,
      url: formValue(form, "url"),
      title: formValue(form, "title"),
      description: formValue(form, "description"),
      learningObjectives: formValue(form, "learningObjectives"),
      topic: formValue(form, "topic"),
      difficulty: formValue(form, "difficulty"),
      position: Number(formValue(form, "position")),
      enabled: new FormData(form).get("enabled") === "on",
    }, "lesson");
  }

  const lessons = data?.courses.flatMap((course) => course.lessons.map((lesson) => ({ ...lesson, courseTitle: course.title }))) ?? [];
  const noCourses = !data?.courses.length;
  let lessonPreview: string | null = null;
  if (lessonPreviewUrl.trim()) {
    try {
      const source = parseYouTubeUrl(lessonPreviewUrl);
      if (source.kind !== "CHANNEL") lessonPreview = source.embedUrl;
    } catch {
      lessonPreview = null;
    }
  }

  return <main className={styles.page}>
    <header className={styles.header}>
      <Link className={styles.brand} href="/learning">LIFE <span>LEARNING MANAGEMENT</span></Link>
      <nav aria-label="Learning management navigation"><Link href="/learning">Student view</Link><Link href="/admin">Administrator</Link></nav>
    </header>
    <div className={styles.content}>
      <div className={styles.heading}>
        <div><p className={styles.eyebrow}>CONTENT OPERATIONS</p><h1>YouTube Learning</h1>
          <p>Manage course metadata and safe YouTube links. LIFE does not host, upload, download, or copy videos.</p></div>
      </div>
      {error && <p className={styles.error} role="alert">{error}<button onClick={() => void load()} type="button">Retry</button></p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      <nav className={styles.managerTabs} aria-label="Learning content types">
        {(["courses", "channels", "lessons"] as const).map((item) => <button aria-pressed={section === item} key={item} onClick={() => setSection(item)} type="button">{item}</button>)}
      </nav>
      {loading && <p aria-live="polite" className={styles.state}>Loading learning content…</p>}
      {section === "courses" && <section className={styles.managerGrid}>
        <form className={styles.managerForm} key={courseEdit?.id ?? "new-course"} onSubmit={submitCourse}>
          <h2>{courseEdit ? "Edit course" : "Create course"}</h2>
          <label>Title<input name="title" defaultValue={courseEdit?.title ?? ""} maxLength={160} required /></label>
          <label>URL slug<input name="slug" defaultValue={courseEdit?.slug ?? ""} maxLength={100} pattern="[a-z0-9]+(-[a-z0-9]+)*" required /></label>
          <label>Topic<input name="topic" defaultValue={courseEdit?.topic ?? ""} maxLength={100} required /></label>
          <label>Description<textarea name="description" defaultValue={courseEdit?.description ?? ""} maxLength={5000} required /></label>
          <label>Publication status<select name="status" defaultValue={courseEdit?.status ?? "DRAFT"}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option><option value="ARCHIVED">Archived</option></select></label>
          <button disabled={working} type="submit">{working ? "Saving…" : "Save course"}</button>
          {courseEdit && <button className={styles.formSecondary} onClick={() => setCourseEdit(null)} type="button">Cancel edit</button>}
        </form>
        <div className={styles.managerList}><h2>Courses ({data?.courses.length ?? 0})</h2>
          {data?.courses.map((course) => <article className={styles.managerItem} key={course.id}>
            <div><b>{course.title}</b><small>{course.topic} · {course.status.toLowerCase()} · {course.lessons.length} lessons</small></div>
            <div><button onClick={() => setCourseEdit(course)} type="button">Edit</button>{course.status !== "ARCHIVED" && <button disabled={working} onClick={() => void disable("disable-course", course.id)} type="button">Archive</button>}</div>
          </article>)}
          {!loading && !data?.courses.length && <p className={styles.emptyLessons}>No courses exist yet.</p>}
        </div>
      </section>}
      {section === "channels" && <section className={styles.managerGrid}>
        <form className={styles.managerForm} key={channelEdit?.id ?? "new-channel"} onSubmit={submitChannel}>
          <h2>{channelEdit ? "Edit channel" : "Add channel"}</h2>
          <label>YouTube channel URL<input name="url" type="url" defaultValue={channelEdit?.url ?? ""} placeholder="https://youtube.com/@channelname" required /></label>
          <label>Display name<input name="title" defaultValue={channelEdit?.title ?? ""} maxLength={160} required /></label>
          <label>Description<textarea name="description" defaultValue={channelEdit?.description ?? ""} maxLength={2000} /></label>
          <label className={styles.checkLabel}><input name="enabled" type="checkbox" defaultChecked={channelEdit?.enabled ?? false} /> Show this channel to students</label>
          <button disabled={working} type="submit">{working ? "Saving…" : "Save channel"}</button>
          {channelEdit && <button className={styles.formSecondary} onClick={() => setChannelEdit(null)} type="button">Cancel edit</button>}
        </form>
        <div className={styles.managerList}><h2>Channels ({data?.channels.length ?? 0})</h2>
          {data?.channels.map((channel) => <article className={styles.managerItem} key={channel.id}>
            <div><b>{channel.title}</b><small>{channel.enabled ? "Enabled" : "Disabled"}</small></div>
            <div><button onClick={() => setChannelEdit(channel)} type="button">Edit</button>{channel.enabled && <button disabled={working} onClick={() => void disable("disable-channel", channel.id)} type="button">Disable</button>}</div>
          </article>)}
          {!loading && !data?.channels.length && <p className={styles.emptyLessons}>No channels have been added.</p>}
        </div>
      </section>}
      {section === "lessons" && <section className={styles.managerGrid}>
        <form className={styles.managerForm} key={lessonEdit?.id ?? "new-lesson"} onSubmit={submitLesson}>
          <h2>{lessonEdit ? "Edit lesson" : "Add video or playlist"}</h2>
          <label>Course<select name="courseId" defaultValue={lessonEdit?.courseId ?? data?.courses[0]?.id ?? ""} required>
            {data?.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select></label>
          <label>Optional channel<select name="channelId" defaultValue={lessonEdit?.channelId ?? ""}>
            <option value="">No channel attribution</option>{data?.channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.title}</option>)}
          </select></label>
          <label>YouTube video or playlist URL<input name="url" type="url" defaultValue={lessonEdit?.url ?? ""} onChange={(event) => setLessonPreviewUrl(event.target.value)} placeholder="https://youtube.com/watch?v=…" required /></label>
          {lessonPreviewUrl.trim() && <div className={styles.playerFrame}>
            {lessonPreview
              ? <iframe title="YouTube lesson preview" src={lessonPreview} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
              : <p className={styles.playerFallback}>Enter a supported YouTube video or playlist URL to preview it.</p>}
          </div>}
          <label>Lesson title<input name="title" defaultValue={lessonEdit?.title ?? ""} maxLength={160} required /></label>
          <label>Description<textarea name="description" defaultValue={lessonEdit?.description ?? ""} maxLength={5000} required /></label>
          <label>Learning objectives<textarea name="learningObjectives" defaultValue={lessonEdit?.learningObjectives.join("\n") ?? ""} placeholder="One objective per line" /></label>
          <div className={styles.formRow}>
            <label>Topic<input name="topic" defaultValue={lessonEdit?.topic ?? ""} maxLength={100} required /></label>
            <label>Difficulty<select name="difficulty" defaultValue={lessonEdit?.difficulty ?? "BEGINNER"}><option value="BEGINNER">Beginner</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option></select></label>
            <label>Order<input name="position" type="number" min="0" max="9999" defaultValue={lessonEdit?.position ?? 0} required /></label>
          </div>
          <label className={styles.checkLabel}><input name="enabled" type="checkbox" defaultChecked={lessonEdit?.enabled ?? false} /> Enable this lesson</label>
          <button disabled={working || noCourses} type="submit">{working ? "Saving…" : "Save lesson"}</button>
          {lessonEdit && <button className={styles.formSecondary} onClick={() => { setLessonEdit(null); setLessonPreviewUrl(""); }} type="button">Cancel edit</button>}
          {noCourses && <p className={styles.formHint}>Create a course before adding lessons.</p>}
        </form>
        <div className={styles.managerList}><h2>Lessons ({lessons.length})</h2>
          {lessons.map((lesson) => <article className={styles.managerItem} key={lesson.id}>
            <div><b>{lesson.title}</b><small>{lesson.courseTitle} · {lesson.sourceType.toLowerCase()} · {lesson.enabled ? "Enabled" : "Disabled"}</small></div>
            <div><button onClick={() => { setLessonEdit(lesson); setLessonPreviewUrl(lesson.url); }} type="button">Edit</button>{lesson.enabled && <button disabled={working} onClick={() => void disable("disable-lesson", lesson.id)} type="button">Disable</button>}</div>
          </article>)}
          {!loading && !lessons.length && <p className={styles.emptyLessons}>No lessons have been added.</p>}
        </div>
      </section>}
      <p className={styles.dataNote}>Removing a link disables or archives its entry; records are retained. The official YouTube player may refuse embedding, in which case students receive an Open on YouTube link.</p>
    </div>
  </main>;
}
