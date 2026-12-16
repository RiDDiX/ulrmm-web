// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import {
  providers,
  providerInputs,
  providerStatus,
  rolloutRequest,
  waveSummary,
} from "./signing";

describe("Code & Driver Signing", () => {
  it("selects seven families with separate hardware and keyless fields", () => {
    expect(providers).toHaveLength(7);
    const modes = providers.map((p) => providerInputs(p, false, false));
    expect(modes[1].kind).toBe("local_pkcs12");
    expect(providerInputs(providers[1], true, false).kind).toBe("pkcs11_hsm");
    expect(modes[6].secrets).toEqual(["oidc"]);
    expect(providerInputs(providers[6], false, true).secrets).not.toContain(
      "oidc",
    );
    expect(providers[5].kernel).toBe("No WHQL");
    for (const { fields, secrets } of modes)
      expect(fields.filter((f) => secrets.includes(f))).toEqual([]);
  });
  it("distinguishes expired, unknown and revoked credentials", () => {
    expect(providerStatus({ warning: 0 })[1]).toBe("Expired");
    expect(providerStatus({ warning: 30 })[0]).toBe("warning");
    expect(providerStatus({ warning: 7 })[0]).toBe("negative");
    expect(providerStatus({})[1]).toBe("Expiry unknown");
    expect(providerStatus({ revoked: true, warning: 0 })[1]).toBe("Revoked");
  });
  it("requires disjoint waves and explicit boolean test consent", () => {
    const members = { canary: ["a"], group: ["b"], fleet: [] };
    const send = () => rolloutRequest("id", members, 60, 5, 45, "true");
    expect(send().allow_unsigned_or_test_signed_kernel_driver).toBe(false);
    expect(() => rolloutRequest("id", members, 60, 5, 0, true)).toThrow();
    members.fleet = ["b"];
    expect(send).toThrow();
    members.canary = [];
    members.fleet = [];
    expect(send).toThrow();
  });
  it("counts rollbacks, refusals and timeouts in their own wave", () => {
    const counts = {
      group: {
        rollback: 1,
        timeout: 2,
        healthy: 250,
        waiting: 3,
        blocked: 1,
        failed: 1,
      },
    };
    expect(waveSummary(counts, "group")).toEqual({
      ok: 250,
      bad: 5,
      total: 258,
    });
    expect(waveSummary(counts, "fleet").total).toBe(0);
    expect(waveSummary(undefined, "group").total).toBe(0);
  });
});
