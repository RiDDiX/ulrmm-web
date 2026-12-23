// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { expect, it } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import webChangelog from "../../CHANGELOG.md?raw";
import ChangelogItem from "@/components/ui/ChangelogItem.vue";
import { changelogParts, parseChangelog } from "./changelog";

const DOCS = "https://github.com/RiDDiX/ulrmm/blob/main/docs/A.md#b";
const render = async (text) =>
  (await renderToString(createSSRApp(ChangelogItem, { text }))).replace(
    /<!--.*?-->/g,
    "",
  );

it("splits bold, code and links and keeps the spaces between them", () => {
  expect(
    changelogParts("**Run**: `a **b**`, see [Guide](docs/A.md#b) 2 * 3"),
  ).toEqual([
    { tag: "strong", text: "Run" },
    { text: ": " },
    { tag: "code", text: "a **b**" },
    { text: ", see " },
    { tag: "a", text: "Guide", href: DOCS },
    { text: " 2 * 3" },
  ]);
  expect(changelogParts("plain [x] (y)")).toEqual([{ text: "plain [x] (y)" }]);
});

it("drops links that are not https", () => {
  for (const target of ["javascript:alert", "http://a.example", "https://["]) {
    expect(changelogParts(`[x](${target})`)).toEqual([{ text: "x" }]);
  }
});

it("renders text, never HTML from the changelog", async () => {
  const html = await render("**a** <img src=x> [G](docs/A.md#b)");
  expect(html).toContain("<strong>a</strong> &lt;img src=x&gt; <a href=");
  expect(html).toContain(`href="${DOCS}"`);
  expect(html).toContain('rel="noopener noreferrer"');
});

it("leaves no markup in our own changelog", () => {
  const items = parseChangelog(webChangelog).flatMap((r) => r.items);
  expect(items.length).toBeGreaterThan(50);
  for (const item of items) {
    const plain = changelogParts(item).filter((p) => !p.tag);
    expect(plain.map((p) => p.text).join("")).not.toMatch(/\*\*|`|\]\(/);
  }
});
