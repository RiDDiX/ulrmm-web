// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import { isoFitsTarget } from "@/api/deploy";

describe("isoFitsTarget", () => {
  it.each([
    ["ubuntu", "debian", false],
    ["debian", "debian", true],
    ["rhel", "rocky", true],
    ["rhel", "fedora", false],
    ["suse", "leap", true],
    ["arch", "cachyos", true],
    ["windows", "debian", false],
    ["unknown", "batocera", true],
  ] as const)("%s media for %s: %s", (os, group, fits) => {
    expect(isoFitsTarget(os, { family: "linux", group })).toBe(fits);
  });

  it("takes only Windows media for Windows", () => {
    const target = { family: "windows", group: "win11" };
    expect(isoFitsTarget("windows", target)).toBe(true);
    expect(isoFitsTarget("unknown", target)).toBe(false);
  });
});
