// Pure helpers for the SVG build. No I/O, so it is easy to test.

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
