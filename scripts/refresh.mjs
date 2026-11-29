// Scheduled refresh: TurboAI RSS -> guides + quiz bank; GitHub public pushes -> "now". Then rebuild.
import { readFile, writeFile } from "node:fs/promises";
import { parseRss, classify, buildQuiz, REPO } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const statePath = new URL("data/state.json", root);
const state = JSON.parse(await readFile(statePath, "utf8").catch(() => '{"quiz":{"current":"","scores":{},"answered":{}},"tips":[]}'));

const rss = await (await fetch("https://www.turboai.dev/rss.xml")).text();
const items = parseRss(rss).map(classify);
const guides = items.filter((i) => i.kind === "guide").slice(0, 30).map(({ title, link, date }) => ({ title, link, date }));
const fresh = buildQuiz(items);
const old = JSON.parse(await readFile(new URL("data/turboai.json", root), "utf8").catch(() => '{"bank":[]}'));
// Keep old questions (answers may still arrive for them), add new ones, cap size.
const bank = [...fresh, ...old.bank.filter((o) => !fresh.some((f) => f.id === o.id))].map(({ id, clue, hash }) => ({ id, clue, hash })).slice(0, 80);
if (!guides.length || !bank.length) throw new Error("RSS returned no guides or no release notes");
await writeFile(new URL("data/turboai.json", root), JSON.stringify({ fetched: new Date().toISOString(), guides, bank }, null, 1) + "\n");
if (!bank.some((b) => b.id === state.quiz.current)) state.quiz.current = bank[0].id;

const headers = { "User-Agent": "profile-readme-refresh", Accept: "application/vnd.github+json" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const owner = REPO.split("/")[0];
const repos = await (await fetch(`https://api.github.com/users/${owner}/repos?sort=pushed&per_page=15&type=owner`, { headers })).json();
const clip = (s, n) => {
  if (s.length <= n) return s;
  const first = s.match(/^.*?[.!?](?=\s|$)/)?.[0];
  return first && first.length <= n ? first : s.slice(0, s.lastIndexOf(" ", n - 1)) + "…";
};
const cutoff = Date.now() - 14 * 864e5;
state.now = repos
  .filter((r) => !r.fork && !r.private && r.full_name !== REPO && Date.parse(r.pushed_at) > cutoff)
  .slice(0, 5)
  .map((r) => ({ repo: r.name, date: r.pushed_at.slice(0, 10), description: clip(r.description || "", 110) }));
await writeFile(statePath, JSON.stringify(state, null, 1) + "\n");
await import("./build.mjs");
