export type YouTubeSource =
  | { kind: "VIDEO"; videoId: string; url: string; embedUrl: string }
  | { kind: "PLAYLIST"; playlistId: string; url: string; embedUrl: string }
  | { kind: "CHANNEL"; channelId: string | null; handle: string | null; url: string };

export class LearningInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LearningInputError";
  }
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,80}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const CHANNEL_HANDLE = /^[A-Za-z0-9._-]{3,30}$/;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);

function boundedText(value: unknown, label: string, maximum: number): string {
  if (typeof value !== "string") throw new LearningInputError(`${label} must be text.`);
  const text = value.trim();
  if (!text || text.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) {
    throw new LearningInputError(`${label} must be non-empty and at most ${maximum} characters.`);
  }
  return text;
}

export function parseYouTubeUrl(value: unknown): YouTubeSource {
  const input = boundedText(value, "YouTube URL", 2048);
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new LearningInputError("Enter a valid supported YouTube URL.");
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || !YOUTUBE_HOSTS.has(host) || url.username || url.password || url.port || url.hash) {
    throw new LearningInputError("Only secure youtube.com and youtu.be links are supported.");
  }

  if (host === "youtu.be") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 1 || !VIDEO_ID.test(parts[0]) || url.search) {
      throw new LearningInputError("Enter a supported YouTube video URL.");
    }
    return {
      kind: "VIDEO",
      videoId: parts[0],
      url: `https://www.youtube.com/watch?v=${parts[0]}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${parts[0]}`,
    };
  }

  if (url.pathname === "/watch") {
    const ids = url.searchParams.getAll("v");
    if (ids.length !== 1 || !VIDEO_ID.test(ids[0])) {
      throw new LearningInputError("A YouTube watch link must contain one valid video ID.");
    }
    return {
      kind: "VIDEO",
      videoId: ids[0],
      url: `https://www.youtube.com/watch?v=${ids[0]}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ids[0]}`,
    };
  }

  if (url.pathname === "/playlist") {
    const ids = url.searchParams.getAll("list");
    if (ids.length !== 1 || !PLAYLIST_ID.test(ids[0])) {
      throw new LearningInputError("A YouTube playlist link must contain one valid playlist ID.");
    }
    return {
      kind: "PLAYLIST",
      playlistId: ids[0],
      url: `https://www.youtube.com/playlist?list=${ids[0]}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${ids[0]}`,
    };
  }

  const handleMatch = /^\/@([A-Za-z0-9._-]{3,30})$/.exec(url.pathname);
  if (handleMatch && !url.search) {
    return {
      kind: "CHANNEL",
      channelId: null,
      handle: handleMatch[1],
      url: `https://www.youtube.com/@${handleMatch[1]}`,
    };
  }

  const channelMatch = /^\/channel\/(UC[A-Za-z0-9_-]{22})$/.exec(url.pathname);
  if (channelMatch && !url.search) {
    return {
      kind: "CHANNEL",
      channelId: channelMatch[1],
      handle: null,
      url: `https://www.youtube.com/channel/${channelMatch[1]}`,
    };
  }

  throw new LearningInputError("Use a YouTube video, playlist, @handle, or /channel/CHANNEL_ID URL.");
}

export function youtubeSourceUrl(input: {
  sourceType: "VIDEO" | "PLAYLIST";
  youtubeVideoId: string | null;
  youtubePlaylistId: string | null;
}) {
  if (input.sourceType === "VIDEO" && input.youtubeVideoId && VIDEO_ID.test(input.youtubeVideoId)) {
    return `https://www.youtube.com/watch?v=${input.youtubeVideoId}`;
  }
  if (input.sourceType === "PLAYLIST" && input.youtubePlaylistId && PLAYLIST_ID.test(input.youtubePlaylistId)) {
    return `https://www.youtube.com/playlist?list=${input.youtubePlaylistId}`;
  }
  throw new Error("Stored lesson source is invalid.");
}

export function youtubeChannelUrl(input: { youtubeChannelId: string | null; handle: string | null }) {
  if (input.youtubeChannelId && CHANNEL_ID.test(input.youtubeChannelId)) {
    return `https://www.youtube.com/channel/${input.youtubeChannelId}`;
  }
  if (input.handle && CHANNEL_HANDLE.test(input.handle)) {
    return `https://www.youtube.com/@${input.handle}`;
  }
  throw new Error("Stored channel source is invalid.");
}
