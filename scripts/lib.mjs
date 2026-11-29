// Pure logic: RSS parsing, quiz and tip handling. No I/O here, so it is easy to test.
import { createHash } from "node:crypto";

export const REPO = "alexsorokoletov/alexsorokoletov";
export const HARNESSES = ["Claude Code", "Codex CLI", "Gemini CLI", "OpenCode", "Amp"];

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'" };
const unescape = (s) => s.replace(/<!\[CDATA\[(.*?)\]\]>/gs, "$1").replace(/&(#?\w+);/g, (m, e) => ENT[e] ?? m).trim();

export function parseRss(text) {
  return [...text.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const get = (tag) => unescape((it.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [, ""])[1]);
    const d = new Date(get("pubDate"));
    return { title: get("title"), link: get("link"), date: isNaN(d) ? "" : d.toISOString().slice(0, 10) };
  });
}

// "Codex CLI v0.172.0: clue" / "Amp 2026-11-24 build: clue" / "OpenCode 2 v2.4.2: clue"
const RELEASE = /^(Claude Code|Codex CLI|Gemini CLI|OpenCode(?: 2)?|Amp)\s+(?:v\d[\w.\-]*|\d{4}-\d{2}-\d{2} build)\s*:\s*(.+)$/;

export function classify(item) {
  const m = item.title.match(RELEASE);
  if (!m) return { ...item, kind: "guide" };
  return { ...item, kind: "release", harness: m[1].replace(/ 2$/, ""), clue: m[2] };
}

// QUIZ_SALT is a repo secret, so the 5 possible answers cannot be hashed by visitors.
export const answerHash = (id, answer, salt = process.env.QUIZ_SALT || "") => createHash("sha256").update(`${salt}:${id}:${answer}`).digest("hex").slice(0, 16);

export function buildQuiz(items) {
  return items
    .filter((i) => i.kind === "release" && i.clue.length <= 90)
    .map((i) => {
      const id = "q" + createHash("sha256").update((process.env.QUIZ_SALT || "") + i.link).digest("hex").slice(0, 6);
      // No link here: the post slug names the harness. Only clue + salted hash are public.
      return { id, clue: i.clue, hash: answerHash(id, i.harness) };
    });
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

// Strict grammar for issue titles. Anything else is ignored.
const QUIZ = /^quiz:\s*(q[0-9a-f]{6})\s+([A-Za-z ]{2,20})$/;
const TIP = /^tip:\s*([a-z0-9 \-:/]{1,40})$/i;

export function handleIssue({ title, user }, state, bank, guides, tipTopics = []) {
  const st = structuredClone(state);
  const t = String(title || "").trim();
  let m;
  if ((m = t.match(QUIZ))) {
    const [, id, raw] = m;
    const answer = HARNESSES.find((h) => h.toLowerCase() === raw.trim().toLowerCase());
    const q = bank.find((b) => b.id === id);
    if (!q || !answer) return { handled: false, state };
    if (st.quiz.current !== id)
      return { handled: true, state, comment: `This question already moved on. Try the new one on the profile: https://github.com/alexsorokoletov` };
    const right = HARNESSES.find((h) => answerHash(id, h) === q.hash);
    const key = `${id}:${user}`;
    const first = !st.quiz.answered[key];
    st.quiz.answered[key] = true;
    let comment;
    if (answer === right) {
      if (first) st.quiz.scores[user] = (st.quiz.scores[user] || 0) + 1;
      st.quiz.current = nextQuestion(bank, id);
      comment = `Correct: **${right}** shipped “${q.clue}”.${first ? "" : " (You already answered this one, so no extra point.)"}`;
    } else {
      comment = `Not this time. It was **${right}**: “${q.clue}”.`;
      st.quiz.current = nextQuestion(bank, id);
    }
    comment += `\n\nEvery release, analyzed: https://www.turboai.dev/trackers\n\nScore for @${user}: ${st.quiz.scores[user] || 0}. New question on the profile: https://github.com/alexsorokoletov`;
    return { handled: true, state: st, comment };
  }
  if ((m = t.match(TIP)) && guides.length) {
    const topic = m[1].trim();
    const g = matchTip(topic, guides);
    // Only topics from the fixed list reach the public README; free text gets a reply only.
    const known = tipTopics.find((k) => k.toLowerCase() === topic.toLowerCase());
    if (known) st.tips = [{ topic: known, link: g.link }, ...st.tips].slice(0, 3);
    return { handled: true, state: st, comment: `**${g.title}**\n\n${g.link}\n\nMore guides and release trackers: https://www.turboai.dev/trackers` };
  }
  return { handled: false, state };
}

export function nextQuestion(bank, currentId) {
  const i = bank.findIndex((b) => b.id === currentId);
  return bank[(i + 1) % bank.length]?.id || "";
}

export const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const issueLink = (title) =>
  `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent('Press "Create". A bot replies in about a minute.')}`;
