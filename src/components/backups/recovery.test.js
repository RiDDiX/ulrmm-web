// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import {
  activeJob,
  artifactJob,
  recoveryRequest,
  skippedPercent,
  timeLeft,
} from "./recovery";

describe("Recovery Center", () => {
  it("normalizes the certificate fingerprint and service list without changing the address", () => {
    const input = {
      devices: "a-b = c-d\nabc=def",
      services: " viostor, vioscsi, ",
      pin: "FF:01",
      device: "/dev/vda",
      mac: "ab:cd:ef:12:34:56",
    };
    const request = recoveryRequest(input);
    expect(request.mapping).toEqual({ "a-b": "c-d", abc: "def" });
    expect(request.services).toEqual(["viostor", "vioscsi"]);
    expect(request.pin).toBe("FF01");
    expect(request.mac).toBe(input.mac);
    expect(() => recoveryRequest({ ...input, devices: "a=b\na=c" })).toThrow();
    expect(() =>
      recoveryRequest({ ...input, devices: "/dev/sda = /dev/sdb" }),
    ).toThrow();
  });
  it("shows a skipped fraction only for a comparison pass", () => {
    expect(
      skippedPercent({ blocks_compared: 80, blocks_matched_skipped: 77 }),
    ).toBe("96.25% skipped");
    expect(skippedPercent({ blocks_compared: 0 })).toBe("Full write");
  });
  it("polls until a job settles and offers only finished files and exports", () => {
    const job = (action, status, result = {}) => ({ action, status, result });
    expect(
      ["preparing", "queued", "running"].every((s) =>
        activeJob(job("push", s)),
      ),
    ).toBe(true);
    expect(activeJob(job("push", "restored"))).toBe(false);
    expect(artifactJob(job("files", "ready"))).toBe(true);
    expect(artifactJob(job("files", "running"))).toBe(false);
    expect(artifactJob(job("boot", "ready"))).toBe(false);
  });
  it("counts the key session down to zero", () => {
    expect(timeLeft(600000, 0)).toBe("10:00");
    expect(timeLeft(61500, 0)).toBe("1:02");
    expect(timeLeft(0, 5000)).toBe("0:00");
  });
});
