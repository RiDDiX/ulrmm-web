// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// Same format the server parses in core/about.py:
// "## <version> (<date>)" headings, "- " items below them.
const HEADING = /^##\s+(\S+)(?:\s+\((\d{4}-\d{2}-\d{2})\))?\s*$/;

export function parseChangelog(text) {
  const releases = [];
  for (const line of (text || "").split(/\r?\n/)) {
    const m = HEADING.exec(line);
    if (m) {
      releases.push({ version: m[1], date: m[2] || null, items: [] });
    } else if (releases.length && line.startsWith("- ")) {
      releases[releases.length - 1].items.push(line.slice(2).trim());
    }
  }
  return releases;
}

const MARKUP = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
const REPO = "https://github.com/RiDDiX/ulrmm/blob/main/";

// only the server changelog has relative links, they point into its repository
function link(target) {
  try {
    const url = new URL(target, REPO);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** The bold, code and link markup of an item as parts to render, no HTML. */
export function changelogParts(item) {
  const parts = [];
  let end = 0;
  for (const m of item.matchAll(MARKUP)) {
    if (m.index > end) parts.push({ text: item.slice(end, m.index) });
    if (m[1]) parts.push({ tag: "strong", text: m[1] });
    else if (m[2]) parts.push({ tag: "code", text: m[2] });
    else {
      const href = link(m[4]);
      parts.push(href ? { tag: "a", text: m[3], href } : { text: m[3] });
    }
    end = m.index + m[0].length;
  }
  if (end < item.length) parts.push({ text: item.slice(end) });
  return parts;
}
