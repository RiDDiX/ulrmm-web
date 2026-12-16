// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import { isWebUrl, rustDeskLink } from "@/utils/helpers";

describe("rustDeskLink", () => {
  it.each([
    ["rustdesk://123?password=x", true],
    ["https://example.com", true],
    ["javascript:alert(1)", false],
    ["http://example.com", false],
    ["", false],
    ["not a url", false],
  ])("%s -> %s", (uri, ok) => {
    expect(rustDeskLink(uri)).toBe(ok);
  });
});

// download links go to openURL only when absolute
describe("isWebUrl", () => {
  it.each([
    ["https://rmm.example/imaging/recovery/download/t/", true],
    ["/imaging/recovery/download/t/", false],
    ["javascript:alert(1)", false],
    [undefined, false],
  ])("%s -> %s", (url, ok) => {
    expect(isWebUrl(url)).toBe(ok);
  });
});
