// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import axios from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateAlert, updateAlerts } from "./alerts";

const invalidateAlerts = vi.hoisted(() => vi.fn());
vi.mock("@/stores/dashboard", () => ({
  useDashboardStore: () => ({ invalidateAlerts }),
}));
vi.mock("axios", () => ({ default: { put: vi.fn(), post: vi.fn() } }));

afterEach(() => vi.resetAllMocks());

describe("alert mutations", () => {
  it("invalidates after accepted single and bulk actions", async () => {
    vi.mocked(axios.put).mockResolvedValue({});
    vi.mocked(axios.post).mockResolvedValue({});

    await updateAlert(4, { type: "unsnooze" });
    expect(axios.put).toHaveBeenCalledWith("alerts/4/", {
      id: 4,
      type: "unsnooze",
    });
    expect(invalidateAlerts).toHaveBeenCalledTimes(1);

    await updateAlerts([5, 6], { bulk_action: "resolve" });
    expect(axios.post).toHaveBeenCalledWith("alerts/bulk/", {
      alerts: [5, 6],
      bulk_action: "resolve",
    });
    expect(invalidateAlerts).toHaveBeenCalledTimes(2);
  });

  it("keeps the existing view after a rejected mutation", async () => {
    vi.mocked(axios.put).mockRejectedValue(new Error("denied"));
    await expect(updateAlert(4, { type: "resolve" })).rejects.toThrow("denied");
    expect(invalidateAlerts).not.toHaveBeenCalled();
  });
});
