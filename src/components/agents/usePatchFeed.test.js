// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { nextTick, reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAgent } from "@/api/agents";
import { fetchAgentUpdates, runAgentUpdateScan } from "@/api/winupdates";
import { notifySuccess } from "@/utils/notify";
import { usePatchFeed } from "./usePatchFeed";

const lifecycle = vi.hoisted(() => ({}));
const clock = vi.hoisted(() => ({}));
const store = vi.hoisted(() => ({ commit: vi.fn() }));
vi.mock("vue", async (original) => ({
  ...(await original()),
  inject: () => vi.fn(),
  onMounted: (run) => (lifecycle.mount = run),
  onBeforeUnmount: (run) => (lifecycle.unmount = run),
}));
vi.mock("@vueuse/core", async () => {
  const { ref } = await vi.importActual("vue");
  return { useTimestamp: () => (clock.current = ref(Date.now())) };
});
vi.mock("vuex", () => ({ useStore: () => store }));
vi.mock("@/stores/dashboard", () => ({
  useDashboardStore: () => ({ isOffline: false }),
}));
vi.mock("@/api/agents", () => ({ fetchAgent: vi.fn() }));
vi.mock("@/api/winupdates", () => ({
  editAgentUpdate: vi.fn(),
  fetchAgentUpdates: vi.fn(),
  runAgentUpdateInstall: vi.fn(),
  runAgentUpdateScan: vi.fn(),
}));
vi.mock("@/utils/notify", () => ({
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

const agent = (agent_id, extra = {}) => ({
  agent_id,
  plat: "linux",
  status: "online",
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", {
    visibilityState: "visible",
    querySelector: () => null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  store.state = reactive({ selectedRow: "ag1" });
  fetchAgent.mockImplementation((id) => Promise.resolve(agent(id)));
  fetchAgentUpdates.mockResolvedValue([]);
  runAgentUpdateScan.mockResolvedValue("Scan queued");
});

afterEach(() => {
  lifecycle.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function openFeed() {
  const feed = usePatchFeed({ afterLoad: vi.fn(), onAgentChange: vi.fn() });
  lifecycle.mount();
  await vi.advanceTimersByTimeAsync(0);
  return feed;
}

describe("patch feed", () => {
  it("scans from Refresh with an empty list and reads the list after completion", async () => {
    const feed = await openFeed();
    expect(feed.rows.value).toEqual([]);
    expect(runAgentUpdateScan).not.toHaveBeenCalled();

    const expires_at = Date.now() + 60_000;
    const op = { id: "one", kind: "scan", state: "queued", expires_at };
    fetchAgent.mockResolvedValue(agent("ag1", { patch_operations: [op] }));
    fetchAgentUpdates.mockResolvedValue([{ id: 1 }]);
    await feed.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(runAgentUpdateScan).toHaveBeenCalledExactlyOnceWith("ag1");
    expect(feed.operations.value).toEqual([op]);
    expect(feed.rows.value).toEqual([{ id: 1 }]);

    fetchAgent.mockResolvedValue(
      agent("ag1", { patch_operations: [{ ...op, state: "completed" }] }),
    );
    fetchAgentUpdates.mockResolvedValue([]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(feed.rows.value).toEqual([]);
    expect(feed.operations.value).toEqual([]);
    expect(fetchAgent.mock.invocationCallOrder.at(-1)).toBeLessThan(
      fetchAgentUpdates.mock.invocationCallOrder.at(-1),
    );
    expect(runAgentUpdateScan).toHaveBeenCalledTimes(1);

    await feed.scan();
    expect(runAgentUpdateScan).toHaveBeenCalledTimes(2);
  });

  it("ignores an outstanding scan response after switching devices", async () => {
    const feed = await openFeed();
    let finish;
    runAgentUpdateScan.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    const pending = feed.scan();

    store.state.selectedRow = "ag2";
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    expect(feed.detail.value.agent_id).toBe("ag2");
    finish("Scan queued for ag1");
    await pending;

    expect(notifySuccess).not.toHaveBeenCalled();
    expect(store.commit).not.toHaveBeenCalledWith("setRefreshSummaryTab", true);
    expect(feed.busy.value).toBe(false);
  });

  it("drops an old device's list and expires visible requests without another read", async () => {
    const feed = await openFeed();
    let finish;
    fetchAgentUpdates.mockReturnValueOnce(
      new Promise((resolve) => (finish = resolve)),
    );
    const pending = feed.load({ silent: true });
    await vi.advanceTimersByTimeAsync(0);

    const expires_at = Date.now() + 1000;
    fetchAgent.mockResolvedValue(
      agent("ag2", {
        plat: "windows",
        patch_operations: [
          { id: "two", kind: "scan", state: "requested", expires_at },
        ],
      }),
    );
    store.state.selectedRow = "ag2";
    await nextTick();
    await vi.advanceTimersByTimeAsync(0);
    finish([{ id: 1 }]);
    await pending;

    expect(feed.detail.value.agent_id).toBe("ag2");
    expect(feed.rows.value).toEqual([]);
    expect(feed.operations.value[0].state).toBe("requested");
    clock.current.value = expires_at;
    expect(feed.operations.value).toEqual([]);
  });
});
