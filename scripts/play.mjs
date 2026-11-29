// Issue handler. Input comes only from env vars (never interpolated into shell).
// Writes .out/comment.md and exits 0 when the issue was a game move; exits 78 when not ours.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { handleIssue } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const rd = async (p) => JSON.parse(await readFile(new URL(p, root), "utf8"));
const turbo = await rd("data/turboai.json");
const state = await rd("data/state.json");
const profile = await rd("data/profile.json");
const r = handleIssue({ title: process.env.ISSUE_TITLE, user: process.env.ISSUE_USER }, state, turbo.bank, turbo.guides, profile.tipTopics);
if (!r.handled) process.exit(78);
await writeFile(new URL("data/state.json", root), JSON.stringify(r.state, null, 1) + "\n");
await mkdir(new URL(".out/", root), { recursive: true });
await writeFile(new URL(".out/comment.md", root), r.comment);
await import("./build.mjs");
