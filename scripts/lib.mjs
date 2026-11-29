// Pure logic: RSS parsing, quiz pick, tip match, text wrap. No I/O, so it is easy to test.

export const HARNESSES = ["Claude Code", "Codex CLI", "Gemini CLI", "OpenCode", "Amp"];

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };
const unescape = (s) => s.replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1").replace(/&(#?\w+);/g, (m, e) => ENT[e] ?? m).trim();

export const site = (url) => url.replace("://www.turboai.dev", "://turboai.dev");

export function parseRss(text) {
  return [...text.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const get = (tag) => unescape((it.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [, ""])[1]);
    const d = new Date(get("pubDate"));
    return { title: get("title"), link: site(get("link")), date: isNaN(d) ? "" : d.toISOString().slice(0, 10) };
  });
}

// "Codex CLI v0.172.0: clue" / "Amp 2026-11-24 build: clue" / "OpenCode 2 v2.4.2: clue"
const RELEASE = /^(Claude Code|Codex CLI|Gemini CLI|OpenCode(?: 2)?|Amp)\s+(v\d[\w.\-]*|\d{4}-\d{2}-\d{2} build)\s*:\s*(.+)$/;

export function classify(item) {
  const m = item.title.match(RELEASE);
  if (!m) return { ...item, kind: "guide" };
  return { ...item, kind: "release", harness: m[1].replace(/ 2$/, ""), version: m[2], clue: m[3] };
}

export function buildQuiz(items) {
  return items
    .filter((i) => i.kind === "release" && i.clue.length <= 90)
    .map(({ clue, harness, version, link }) => ({ clue, harness, version, link }));
}

// One question per day, same for everyone that day.
export function pickQuestion(bank, isoDate) {
  const day = Math.floor(Date.parse(isoDate + "T00:00:00Z") / 864e5);
  return bank[day % bank.length];
}

export function matchTip(topic, guides) {
  // Whole-word match, singular/plural folded ("subagents" = "subagent", not "subagentStatusLine").
  const norm = (str) => str.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1).map((w) => w.replace(/s$/, ""));
  const words = norm(topic);
  let best = null, bestScore = 0;
  for (const g of guides) {
    const hay = new Set(norm(g.title + " " + g.link.split("/").pop()));
    const score = words.reduce((s, w) => s + (hay.has(w) ? 1 : 0), 0);
    if (score > bestScore) { best = g; bestScore = score; }
  }
  return best || guides[0];
}

export function wrap(text, width) {
  const out = [];
  let line = "";
  // Keep separators like "·" at the end of a line, never at the start.
  const words = text.split(/\s+/).reduce((acc, w) => (w === "·" && acc.length ? [...acc.slice(0, -1), acc.at(-1) + " ·"] : [...acc, w]), []);
  for (const w of words) {
    if (line && (line + " " + w).length > width) { out.push(line); line = w; }
    else line = line ? line + " " + w : w;
  }
  if (line) out.push(line);
  return out;
}

export const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
