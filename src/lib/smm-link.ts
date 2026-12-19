/**
 * Boost link guard — pure validation shared by client + server.
 * A wrong link means paying the provider to boost the wrong
 * account/post (or nothing), so payment is blocked until the link
 * matches BOTH the platform and the service type:
 *  - profile services (followers/subscribers/members/profile
 *    views): profile link or @username.
 *  - post services (likes/views/comments/shares/saves): the
 *    specific post/video link. A username is rejected with an
 *    example, because likes cannot land on a profile.
 * Returns the normalised link sent to the provider.
 */
export type SmmLinkKind = "profile" | "post" | "any";
export class SmmLinkError extends Error {}

const HOSTS: Record<string, { label: string; hosts: string[]; profileExample: string; postExample: string }> = {
  instagram: { label: "Instagram", hosts: ["instagram.com"], profileExample: "instagram.com/yourname or @yourname", postExample: "instagram.com/p/ABC123 or instagram.com/reel/ABC123" },
  tiktok: { label: "TikTok", hosts: ["tiktok.com"], profileExample: "tiktok.com/@yourname or @yourname", postExample: "tiktok.com/@yourname/video/1234567890 (vm.tiktok.com share links also work)" },
  youtube: { label: "YouTube", hosts: ["youtube.com", "youtu.be"], profileExample: "youtube.com/@yourchannel or @yourchannel", postExample: "youtube.com/watch?v=ABC123 or youtu.be/ABC123" },
  x: { label: "X", hosts: ["x.com", "twitter.com"], profileExample: "x.com/yourname or @yourname", postExample: "x.com/yourname/status/1234567890" },
  facebook: { label: "Facebook", hosts: ["facebook.com", "fb.com", "fb.watch"], profileExample: "facebook.com/yourpage", postExample: "facebook.com/yourpage/posts/1234567890 or an fb.watch link" },
  telegram: { label: "Telegram", hosts: ["t.me", "telegram.me", "telegram.org"], profileExample: "t.me/yourchannel or @yourchannel", postExample: "t.me/yourchannel/123" },
};
export const smmPlatformLabel = (p: string) => HOSTS[p]?.label ?? "social media";

/** What the link must point at, from the service name/category. */
export function smmLinkKind(serviceName: string, category = ""): SmmLinkKind {
  const t = `${category} ${serviceName}`.toLowerCase();
  if (/\b(follower|subscriber|member|friend|profile view|channel view|page like|page follower)/.test(t)) return "profile";
  if (/\b(like|view|comment|share|save|repost|retweet|watch|play|reaction|vote|poll|story|reel|live)/.test(t)) return "post";
  return "any";
}
export const smmLinkHint = (platform: string, kind: SmmLinkKind): string => {
  const h = HOSTS[platform];
  if (!h) return "Paste the full public link for this service.";
  return kind === "profile"
    ? `Profile link needed — e.g. ${h.profileExample}. Account must be public.`
    : kind === "post"
      ? `Post/video link needed — e.g. ${h.postExample}. Open the post, tap Share → Copy link.`
      : `Public ${h.label} link — e.g. ${h.profileExample}.`;
};

const RESERVED: Record<string, string[]> = {
  instagram: ["p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "about", "developer"],
  tiktok: ["discover", "foryou", "live", "music", "tag", "search", "upload", "login"],
  youtube: ["watch", "shorts", "live", "results", "feed", "playlist", "channel", "c", "user", "hashtag"],
  x: ["home", "explore", "search", "notifications", "messages", "i", "settings", "login", "signup", "hashtag"],
  facebook: ["watch", "groups", "events", "marketplace", "gaming", "login", "help", "profile.php", "share", "reel", "stories", "photo", "video"],
  telegram: ["joinchat", "addstickers", "share", "s", "iv"],
};
const USER_RE: Record<string, RegExp> = {
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  tiktok: /^[A-Za-z0-9._]{2,24}$/,
  youtube: /^[A-Za-z0-9._-]{3,30}$/,
  x: /^[A-Za-z0-9_]{1,15}$/,
  facebook: /^[A-Za-z0-9.]{5,50}$/,
  telegram: /^[A-Za-z0-9_]{5,32}$/,
};
function canonicalProfile(platform: string, user: string): string {
  switch (platform) {
    case "instagram": return `https://www.instagram.com/${user}/`;
    case "tiktok": return `https://www.tiktok.com/@${user}`;
    case "youtube": return `https://www.youtube.com/@${user}`;
    case "x": return `https://x.com/${user}`;
    case "facebook": return `https://www.facebook.com/${user}`;
    case "telegram": return `https://t.me/${user}`;
    default: return user;
  }
}
const seg = (u: URL) => u.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });

/** Classify a platform URL path as profile/post/null(unknown). */
function classify(platform: string, u: URL): "profile" | "post" | null {
  const s = seg(u); const host = u.hostname.toLowerCase();
  switch (platform) {
    case "instagram":
      if ((s[0] === "p" || s[0] === "reel" || s[0] === "reels" || s[0] === "tv") && s[1]) return "post";
      if (s.length === 1 && USER_RE.instagram.test(s[0]) && !RESERVED.instagram.includes(s[0].toLowerCase())) return "profile";
      return null;
    case "tiktok":
      if (host === "vm.tiktok.com" || host === "vt.tiktok.com") return s.length >= 1 ? "post" : null;
      if (s[0]?.startsWith("@") && s[1] === "video" && /^\d+$/.test(s[2] ?? "")) return "post";
      if (s.length === 1 && s[0].startsWith("@") && USER_RE.tiktok.test(s[0].slice(1))) return "profile";
      return null;
    case "youtube":
      if (host === "youtu.be") return s[0] ? "post" : null;
      if (s[0] === "watch" && u.searchParams.get("v")) return "post";
      if ((s[0] === "shorts" || s[0] === "live" || s[0] === "embed") && s[1]) return "post";
      if (s[0]?.startsWith("@") && USER_RE.youtube.test(s[0].slice(1))) return "profile";
      if ((s[0] === "channel" || s[0] === "c" || s[0] === "user") && s[1]) return "profile";
      return null;
    case "x":
      if (s[1] === "status" && /^\d+$/.test(s[2] ?? "")) return "post";
      if (s.length === 1 && USER_RE.x.test(s[0]) && !RESERVED.x.includes(s[0].toLowerCase())) return "profile";
      return null;
    case "facebook":
      if (host === "fb.watch") return s[0] ? "post" : null;
      if (s[0] === "profile.php" && u.searchParams.get("id")) return "profile";
      if (s.includes("posts") || s.includes("videos") || s[0] === "watch" || s[0] === "share" || s[0] === "reel" || s[0] === "photo" || s[0] === "story.php" || u.searchParams.get("story_fbid")) return "post";
      if (s.length === 1 && USER_RE.facebook.test(s[0]) && !RESERVED.facebook.includes(s[0].toLowerCase())) return "profile";
      if (s[0] === "groups" && s[1]) return "profile";
      return null;
    case "telegram":
      if (s[0] === "s" && s[1]) return s[2] && /^\d+$/.test(s[2]) ? "post" : "profile";
      if (s.length === 2 && USER_RE.telegram.test(s[0]) && /^\d+$/.test(s[1])) return "post";
      if (s.length === 1 && USER_RE.telegram.test(s[0]) && !RESERVED.telegram.includes(s[0].toLowerCase())) return "profile";
      return null;
    default: return null;
  }
}

export function validateSmmLinkForService(
  platform: string, raw: string, serviceName = "", category = ""
): string {
  const link = String(raw || "").trim().replace(/\s+/g, "");
  const kind = smmLinkKind(serviceName, category);
  const h = HOSTS[platform];
  if (!link || link.length > 500)
    throw new SmmLinkError(`Paste the correct ${h?.label ?? ""} link first — ${smmLinkHint(platform, kind)}`);
  if (/password|login|otp|verification/i.test(link))
    throw new SmmLinkError("Never enter a password or login code. Public link only.");
  if (!h) { // other/unknown platform: full https link only
    let u: URL;
    try { u = new URL(link.startsWith("http") ? link : `https://${link}`); } catch { throw new SmmLinkError("Paste the full public link, e.g. https://…"); }
    if (u.protocol !== "https:" || !u.hostname.includes(".")) throw new SmmLinkError("Paste the full public https link for this service.");
    return u.toString();
  }
  // Bare username / @username
  const bare = link.replace(/^@/, "");
  if (!link.includes("/") && !link.includes("://")) {
    if (kind === "post")
      throw new SmmLinkError(`This service needs the post/video link, not a username — e.g. ${h.postExample}. Open the post, tap Share → Copy link, then paste it here.`);
    if (!USER_RE[platform].test(bare) || RESERVED[platform].includes(bare.toLowerCase()))
      throw new SmmLinkError(`That username does not look right for ${h.label}. Use e.g. ${h.profileExample}.`);
    return canonicalProfile(platform, bare);
  }
  let u: URL;
  try { u = new URL(link.startsWith("http") ? link : `https://${link}`); }
  catch { throw new SmmLinkError(`That link is not valid. Use e.g. ${kind === "post" ? h.postExample : h.profileExample}.`); }
  if (u.protocol !== "https:" && u.protocol !== "http:")
    throw new SmmLinkError(`Paste a normal ${h.label} web link — e.g. ${kind === "post" ? h.postExample : h.profileExample}.`);
  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const hostOk = h.hosts.some((x) => host === x || host.endsWith(`.${x}`));
  if (!hostOk) {
    const other = Object.entries(HOSTS).find(([, v]) => v.hosts.some((x) => host === x || host.endsWith(`.${x}`)));
    throw new SmmLinkError(other
      ? `That is a ${other[1].label} link, but this service is for ${h.label}. Paste your ${h.label} link — e.g. ${kind === "post" ? h.postExample : h.profileExample}. Nothing was charged.`
      : `That is not a ${h.label} link. Paste your ${h.label} link — e.g. ${kind === "post" ? h.postExample : h.profileExample}. Nothing was charged.`);
  }
  const found = classify(platform, u);
  if (!found)
    throw new SmmLinkError(`We could not recognise that ${h.label} link. Use ${kind === "post" ? `the post/video link, e.g. ${h.postExample}` : `your profile link, e.g. ${h.profileExample}`}. Nothing was charged.`);
  if (kind === "post" && found === "profile")
    throw new SmmLinkError(`That is your ${h.label} profile link, but this service boosts a specific post/video. Paste the post link — e.g. ${h.postExample}. Nothing was charged.`);
  if (kind === "profile" && found === "post")
    throw new SmmLinkError(`That is a ${h.label} post link, but this service boosts your profile/channel. Paste your profile link — e.g. ${h.profileExample}. Nothing was charged.`);
  u.protocol = "https:";
  return u.toString();
}
