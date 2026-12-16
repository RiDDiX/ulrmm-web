// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { backupBadge, useAgentBackups } from "./useAgentBackups";

const get = vi.hoisted(() => vi.fn());
vi.mock("@/api/http", () => ({ endpoint: () => ({ get }) }));

const ready = { ready: true, alerts: [], last_verified_at: "2026-12-10" };
const page = (agent_id) => ({ rows: [{ agent_id, ...ready }], total: 2 });

let scope;
function mount(ids) {
  const denied = ref(false);
  scope = effectScope();
  const badges = scope.run(() => useAgentBackups(ids, denied));
  return { badges, denied };
}
afterEach(() => {
  scope?.stop();
  get.mockReset();
});

describe("agent backup status", () => {
  it("distinguishes readiness, a verified point, a running backup and alerts", () => {
    expect(backupBadge(ready).label).toBe("Verified");
    expect(backupBadge({ ...ready, last_verified_at: null }).label).toBe(
      "No point",
    );
    expect(backupBadge({ ...ready, ready: false }).label).toBe("Not ready");
    expect(backupBadge({ ...ready, run: { status: "running" } }).label).toBe(
      "Running",
    );
    expect(backupBadge({ ...ready, alerts: ["stale"] }).label).toBe("Stale");
  });

  it("pages only until the displayed IDs are covered and reuses the result", async () => {
    const ids = ref(["a"]);
    get.mockResolvedValueOnce(page("a")).mockResolvedValueOnce(page("b"));
    const { badges } = mount(ids);
    await nextTick();
    expect(badges.value.get("a").label).toBe("Verified");
    expect(get).toHaveBeenCalledOnce();
    ids.value = ["b"];
    await vi.waitFor(() => expect(badges.value.has("b")).toBe(true));
    expect(get).toHaveBeenLastCalledWith(
      "/fleet/",
      expect.objectContaining({
        params: { limit: 500, offset: 1 },
        silent: true,
      }),
    );
    ids.value = ["a"];
    await nextTick();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("discards stale responses and respects a denied fleet read", async () => {
    const first = Promise.withResolvers();
    const ids = ref(["a"]);
    get
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce({ response: { status: 403 } });
    const { badges, denied } = mount(ids);
    ids.value = ["b"];
    await vi.waitFor(() => expect(denied.value).toBe(true));
    first.resolve(page("a"));
    ids.value = ["c"];
    await nextTick();
    expect(badges.value.size).toBe(0);
    expect(get).toHaveBeenCalledTimes(2);
  });
});
