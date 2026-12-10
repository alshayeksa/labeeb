/** Which addresses Labeeb can download a video from, and how. */

/** The 11-character video id of a YouTube watch, shorts, embed, live or youtu.be address. */
export function youtubeVideoId(value: string): string | null {
  try {
    const u = new URL(value);
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password || u.port) return null;
    let id = "";
    if (u.hostname === "youtu.be") id = u.pathname.replace(/^\/|\/$/g, "");
    else if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"].includes(u.hostname)) {
      const parts = u.pathname.split("/").filter(Boolean);
      id = u.pathname === "/watch" ? u.searchParams.get("v") ?? ""
        : parts.length === 2 && ["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : "";
    }
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}
export const isYouTubeVideo = (value: string) => youtubeVideoId(value) !== null;

/**
 * How a video address is downloaded: a YouTube video, a media file served directly, or the
 * page of a video on any other site (TikTok, Snapchat, Instagram, X…), which the download
 * engine reads. Null when the address is not one Labeeb would hand to the engine.
 */
export type VideoKind = "youtube" | "direct" | "page";
export function videoKind(value: string): VideoKind | null {
  if (isYouTubeVideo(value)) return "youtube";
  try {
    const u = new URL(value.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.port || value.length > 2048) return null;
    const host = u.hostname;
    if (!host.includes(".") || /^[\d.]+$/.test(host) || host.startsWith("[") || /\.(local|localhost|internal)$/.test(host)) return null;
    return /\.(mp4|webm|ogv|mov|m4v)$/i.test(u.pathname) ? "direct" : "page";
  } catch { return null; }
}

const videoSites = /(^|\.)(youtube\.com|youtu\.be|tiktok\.com|snapchat\.com|instagram\.com|facebook\.com|fb\.watch|x\.com|twitter\.com|threads\.net|threads\.com|reddit\.com|twitch\.tv|vimeo\.com|dailymotion\.com|pinterest\.com|linkedin\.com|bilibili\.com|vk\.com|ok\.ru|rumble\.com|kick\.com|likee\.video|kwai\.com|streamable\.com|soundcloud\.com)$/i;
/** True on the sites people download videos from, where the toolbar offers a download button. */
export function isVideoSite(value: string): boolean {
  try { const u = new URL(value); return u.protocol === "https:" && videoSites.test(u.hostname) && videoKind(value) !== null; } catch { return false; }
}
