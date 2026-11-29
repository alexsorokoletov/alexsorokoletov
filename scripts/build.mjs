// Builds svg/*.svg and README.md from data/*.json. Run: node scripts/build.mjs
// Static: the hero and the TurboAI window are terminal-style SVGs (wide + phone, light + dark).
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import subsetFont from "subset-font";
import { xml, wrap } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const rd = async (p) => JSON.parse(await readFile(new URL(p, root), "utf8"));
const profile = await rd("data/profile.json");

const THEMES = {
  light: { bg: "#fbfaf7", fg: "#2a2622", dim: "#857d74", prompt: "#b4531a", ok: "#2e7d4f", bad: "#b42318", key: "#5b4bb7", border: "#e4ded4" },
  dark: { bg: "#16130f", fg: "#ece4d8", dim: "#9a9084", prompt: "#f08a4b", ok: "#6fcf97", bad: "#ff8a7a", key: "#a99bff", border: "#2c261f" },
};
// wide = desktop README column; narrow = phones (picked with a max-width media query).
const LAYOUTS = { wide: { w: 680, fs: 15, big: 25 }, narrow: { w: 360, fs: 14, big: 19 } };
const PAD = 20;
const cols = (L, fs = L.fs) => Math.floor((L.w - 2 * PAD) / (fs * 0.6));
const FONT = "JBM, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const FILES = { 400: "JetBrainsMono-Regular.ttf", 800: "JetBrainsMono-ExtraBold.ttf" };

const fontCache = new Map();
async function fontCss(text) {
  const chars = [...new Set(text + "0123456789 ")].sort().join("");
  if (fontCache.has(chars)) return fontCache.get(chars);
  let css = "";
  for (const [w, file] of Object.entries(FILES)) {
    const sub = await subsetFont(await readFile(new URL(`fonts/${file}`, root)), chars, { targetFormat: "woff2", noLayoutClosure: true });
    css += `@font-face{font-family:JBM;font-weight:${w};src:url(data:font/woff2;base64,${sub.toString("base64")}) format("woff2")}`;
  }
  fontCache.set(chars, css);
  return css;
}

// A line = array of segments {t, c (theme color key), w (weight)}; line options: fs, gap (extra space above), cls.
const seg = (t, c = "fg", w = 400) => ({ t, c, w });

async function panel({ lines, L, c, dots = false, label, extraCss = "", padY = 12 }) {
  let y = dots ? 30 : padY;
  const els = [];
  for (const ln of lines) {
    const fs = ln.fs || L.fs;
    const lh = Math.round(fs * 1.55);
    y += (ln.gap || 0);
    const base = y + Math.round(lh * 0.72);
    y += lh;
    let x = PAD + (ln.indent || 0) * fs * 0.6;
    const chars = ln.segs.reduce((n, sg) => n + [...sg.t].length, 0);
    if (x + chars * fs * 0.6 > L.w - 12) throw new Error(`text overflows ${L.w}px panel: "${ln.segs.map((sg) => sg.t).join("")}"`);
    const spans = ln.segs.map((s) => `<tspan fill="${c[s.c]}"${s.w !== 400 ? ` font-weight="${s.w}"` : ""}>${xml(s.t)}</tspan>`).join("");
    els.push(`<text${ln.cls ? ` class="${ln.cls}"` : ""}${ln.style ? ` style="${ln.style}"` : ""} x="${x}" y="${base}" font-size="${fs}" xml:space="preserve">${spans}</text>`);
  }
  const h = y + padY;
  const text = lines.flatMap((l) => l.segs.map((s) => s.t)).join("");
  const dotEls = dots ? [20, 36, 52].map((cx) => `<circle cx="${cx}" cy="18" r="5" fill="${c.border}"/>`).join("") : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L.w}" height="${h}" viewBox="0 0 ${L.w} ${h}" role="img" aria-label="${xml(label)}">
<style>${await fontCss(text)}text{font-family:${FONT}}${extraCss}</style>
<rect x="0.5" y="0.5" width="${L.w - 1}" height="${h - 1}" rx="10" fill="${c.bg}" stroke="${c.border}"/>${dotEls}
${els.join("\n")}
</svg>`;
}

// key + text with a hanging indent (wide) or key on its own line (narrow)
function kv(key, text, L, { keyColor = "key", textColor = "fg", keyW = 11 } = {}) {
  const n = cols(L);
  if (L === LAYOUTS.wide) {
    return wrap(text, n - keyW).map((t, i) => ({ segs: [seg(i ? "" : key.padEnd(keyW), keyColor, 800), seg(i ? " ".repeat(keyW) + t : t, textColor)] }));
  }
  return [{ segs: [seg(key, keyColor, 800)] }, ...wrap(text, n - 2).map((t) => ({ indent: 2, segs: [seg(t, textColor)] }))];
}

const out = new Map(); // name -> {layout:{theme:svg}}
async function make(name, build) {
  const v = {};
  for (const [ln, L] of Object.entries(LAYOUTS)) {
    v[ln] = {};
    for (const [tn, c] of Object.entries(THEMES)) v[ln][tn] = await build(L, c);
  }
  out.set(name, v);
}

// ---------- sections ----------
const typing = `.ty{animation:ty 1s steps(28,end) both}@keyframes ty{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}.fi{animation:fi .6s ease-out both}@keyframes fi{from{opacity:0}to{opacity:1}}@media (prefers-reduced-motion:reduce){.ty,.fi{animation:none}}`;
await make("hero", (L, c) => {
  let t = 0.2;
  const step = (cls, d) => { const s = `animation-delay:${t.toFixed(1)}s`; t += d; return { cls, style: s }; };
  const lines = [
    { ...step("ty", 0.8), segs: [seg("~/alex $ claude", "dim")] },
    { ...step("ty", 0.9), segs: [seg("> ", "prompt"), seg("who is alexsorokoletov?")] },
  ];
  const head = profile.headline.join(" ");
  profile.headline.flatMap((h) => wrap(h, cols(L, L.big))).forEach((h, i) => lines.push({ ...step("ty", 0.7), fs: L.big, gap: i ? 0 : 8, segs: [seg(h, "fg", 800)] }));
  profile.about.forEach((a, i) =>
    wrap(a, cols(L) - 2).forEach((p, j) => lines.push({ ...step("fi", 0.25), gap: i === 0 && j === 0 ? 10 : 0, indent: j ? 2 : 0, segs: j ? [seg(p, "dim")] : [seg("● ", "ok"), seg(p, "dim")] }))
  );
  return panel({ lines, L, c, dots: true, label: `${head} ${profile.about.join(". ")}`, extraCss: typing });
});

const cmdLine = (L, cmd, note = "") => {
  const fits = 2 + cmd.length + 2 + note.length <= cols(L);
  return { segs: [seg("$ ", "prompt", 800), seg(cmd, "fg", 800), seg(note && fits ? "  " + note : "", "dim")] };
};
await make("turboai", (L, c) =>
  panel({
    L, c, dots: true,
    label: `turboai --help. ${profile.turboai.map((t) => t.text).join(". ")}`,
    lines: [
      cmdLine(L, "turboai --help", "AI coding CLIs, tracked"),
      ...profile.turboai.flatMap((t, i) => kv(t.cmd, t.text, L).map((x, j) => ({ ...x, gap: !i && !j ? 8 : 0 }))),
    ],
  })
);

// ---------- write ----------
await rm(new URL("svg/", root), { recursive: true, force: true });
await mkdir(new URL("svg/", root), { recursive: true });
for (const [name, v] of out) for (const ln in v) for (const tn in v[ln]) await writeFile(new URL(`svg/${name}-${ln}-${tn}.svg`, root), v[ln][tn]);

const alt = (s) => xml(s.replace(/\s+/g, " "));
const pic = (name, label) =>
  `<picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="svg/${name}-narrow-dark.svg"><source media="(max-width: 600px)" srcset="svg/${name}-narrow-light.svg"><source media="(prefers-color-scheme: dark)" srcset="svg/${name}-wide-dark.svg"><img src="svg/${name}-wide-light.svg" alt="${alt(label)}" width="680"></picture>`;
const link = (href, inner) => `<a href="${href}">${inner}</a>`;
const block = (...items) => `<p>\n${items.join("<br>\n")}\n</p>`;

const R = [];
R.push(block(link("https://turboai.dev/trackers", pic("hero", `${profile.headline.join(" ")} ${profile.about.join(". ")}`))), "");
R.push(block(link("https://turboai.dev", pic("turboai", `turboai --help: ${profile.turboai.map((t) => t.text).join(". ")}`))), "");
await writeFile(new URL("README.md", root), R.join("\n"));
console.log(`built README.md + ${out.size * 4} svgs`);
