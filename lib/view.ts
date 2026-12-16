import "server-only";
import { index } from "./algo";
import type { Index } from "./parse";

// What each weight's action is, in words that finish "When a viewer …". Checked against the action names the model is
// trained on (phoenix/xrex/data/recsys/constants.py). A weight missing here falls back to its own name.
const DOES: Record<string, string> = {
  FavoriteWeight: "likes it",
  ReplyWeight: "replies",
  RetweetWeight: "reposts it",
  QuoteWeight: "quotes it",
  ShareWeight: "shares it",
  ShareViaDmWeight: "sends it in a DM",
  ShareViaCopyLinkWeight: "copies the link",
  FollowAuthorWeight: "follows the author",
  ClickWeight: "opens the post",
  OpenLinkWeight: "opens its link",
  PhotoExpandWeight: "expands the photo",
  VideoOpenWeight: "opens the video",
  QuotedClickWeight: "opens the quoted post",
  DwellWeight: "stops on it",
  ContDwellTimeWeight: "spends time on it",
  ContClickDwellTimeWeight: "opens it and stays",
  VideoContinuationWeight: "keeps watching video",
  ProfileVisitSecsWeight: "stays on the profile",
  PostVideoWeight: "posts a video",
  PostUnexploredWeight: "gets a new post few have seen", // compute_post_unexplored_labels in phoenix's recsys_batch.py
  NotInterestedWeight: "taps not interested",
  MuteAuthorWeight: "mutes the author",
  BlockAuthorWeight: "blocks the author",
  ReportWeight: "reports it",
  NotDwelledWeight: "scrolls past",
};

// The same actions as things that can be counted: [name, is it plural].
const NOUN: Record<string, [string, boolean]> = {
  FavoriteWeight: ["likes", true],
  ReplyWeight: ["replies", true],
  RetweetWeight: ["reposts", true],
  QuoteWeight: ["quotes", true],
  ShareWeight: ["shares", true],
  ShareViaDmWeight: ["DM shares", true],
  ShareViaCopyLinkWeight: ["copied links", true],
  FollowAuthorWeight: ["follows", true],
  ClickWeight: ["opening a post", false],
  OpenLinkWeight: ["opened links", true],
  PhotoExpandWeight: ["expanding a photo", false],
  VideoOpenWeight: ["opening a video", false],
  VqvWeight: ["quality video views", true],
  DwellWeight: ["stopping on a post", false],
  ContDwellTimeWeight: ["time on a post", false],
  ContClickDwellTimeWeight: ["time after opening", false],
  VideoContinuationWeight: ["watching more video", false],
  ProfileVisitSecsWeight: ["time on a profile", false],
  PostUnexploredWeight: ["little-seen posts", true],
  PostVideoWeight: ["posting a video", false],
  NotInterestedWeight: ["“not interested”", false],
  MuteAuthorWeight: ["mutes", true],
  BlockAuthorWeight: ["blocks", true],
  ReportWeight: ["reports", true],
};

const capital = (s: string) => s.replace(/[a-z]/i, (c) => c.toUpperCase());

/** "QuoteWeight" → "Quotes"; anything without a name of its own, "MaxSeqLengthScoring" → "Max seq length scoring". */
export const label = (name: string) => capital(NOUN[name]?.[0] ?? name.replace(/Weight$/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase());

/** The ranking service's non-zero per-action weights, the ones xai-value-model/scoring.rs sums, best first. */
export const scoringWeights = () =>
  index()
    .params.filter((p) => p.file === "vm-ranker/params.rs" && p.name.endsWith("Weight") && p.type === "f64" && Number(p.value))
    .map((p) => ({ ...p, n: Number(p.value), does: DOES[p.name] ?? label(p.name).toLowerCase() }))
    .sort((a, b) => b.n - a.n);

/** A commit's parameter changes with the two copies of a shared parameter merged into one line, weights first. */
export function valueChanges(c: Index["commits"][number]) {
  const out = new Map(c.params.changed.map((p) => [`${p.name}|${p.to}`, { name: p.name, from: p.from, to: p.to }]));
  const rank = (p: { name: string; to: string }) => (p.to.length > 14 ? 2 : p.name.endsWith("Weight") ? 0 : 1);
  return [...out.values()].sort((a, b) => rank(a) - rank(b));
}

/** One plain sentence for a commit, from its largest ranking change, else what it added, else where it landed. */
export function headline(c: Index["commits"][number]) {
  if (c.sha === index().commits.at(-1)!.sha) return "The code goes public.";
  if (!c.hasPatch) return "A very large update."; // too big to read for settings
  const w = valueChanges(c).find((p) => NOUN[p.name] && Number.isFinite(Number(p.to)));
  if (w) {
    const from = Number(w.from), to = Number(w.to);
    const s = NOUN[w.name][1] ? "" : "s"; // quotes count, posting a video counts
    if (to === 0) return `${label(w.name)} stop${s} counting.`;
    if (from === 0) return `${label(w.name)} start${s} counting.`;
    if (to < 0) return `${label(w.name)} hurt${s} ${to < from ? "more" : "less"}.`;
    return `${label(w.name)} count${s} for ${to > from ? "more" : "less"}.`;
  }
  const dir = Object.entries(c.systems).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (valueChanges(c).length) return "Settings tuned.";
  return dir ? `Work on ${dir}.` : "A small edit.";
}
