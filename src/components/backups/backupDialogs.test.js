// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, proxyRefs, ssrContextKey } from "vue";
import BackupPolicyDialog from "./BackupPolicyDialog.vue";
import BackupRecovery from "./BackupRecovery.vue";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
const confirm = vi.hoisted(() => ({ ok: null }));
vi.mock("@/api/http", () => ({ endpoint: () => http }));
vi.mock("@/utils/notify", () => ({ notifySuccess: vi.fn() }));
vi.mock("vuex", async (original) => ({
  ...(await original()),
  useStore: () => ({
    state: { is_superuser: true },
    getters: { formatDate: (value) => value },
  }),
}));
vi.mock("quasar", async (original) => ({
  ...(await original()),
  useQuasar: () => ({
    notify: vi.fn(),
    dialog: () => ({ onOk: (fn) => (confirm.ok = fn) }),
  }),
}));

let app;
// runs the script of a dialog with its lifecycle, without a DOM
function open(component, props) {
  let vm;
  const { createApp } = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
  });
  app = createApp({
    setup() {
      const context = { emit: vi.fn(), expose() {} };
      vm = proxyRefs(component.setup(props, context));
      return () => null;
    },
  });
  app.provide(ssrContextKey, {});
  app.mount({});
  return vm;
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const refused = (status, detail) =>
  Object.assign(new Error(detail), { response: { status, data: { detail } } });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
});
afterEach(() => {
  app?.unmount();
  app = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("backup policy dialog", () => {
  it("compares hooks with the last save, not with the opened policy", async () => {
    const hook = { script_id: 3, phase: "pre-backup", env_vars: [] };
    http.put.mockResolvedValue({ id: 5, warnings: [{ legacy: true }] });
    const vm = open(BackupPolicyDialog, {
      policy: { id: 5, name: "DB", scope: "global", config: {} },
      targets: [],
      policies: [],
    });
    vm.draft.config.hooks = [hook];
    await vm.save();
    expect(http.put.mock.lastCall[1].config.hooks).toHaveLength(1);
    delete vm.draft.config.hooks;
    await vm.save();
    expect(http.put.mock.lastCall[1].keep_hooks).toBeUndefined();
    expect(http.put.mock.lastCall[1].config).not.toHaveProperty("hooks");
  });
});

describe("backup recovery dialog", () => {
  const job = { id: "j1", action: "export", status: "running", result: {} };
  const locked = () =>
    Promise.reject(refused(423, "Unlock this backup key first."));
  let answers;
  // like axios, an aborted signal refuses a request before it is sent
  const calls = (name) =>
    http.post.mock.calls.filter(([url]) => url.endsWith(`/${name}/`));
  async function recovery(initialTab = "verify") {
    http.post.mockImplementation(async (url, body, config) => {
      if (config.signal?.aborted) throw new Error("canceled");
      return answers[url.split("/").at(-2)](body);
    });
    const vm = open(BackupRecovery, {
      row: { id: "p1", key: "k1", storage_v2: { mode: "zk" } },
      source: "a1",
      initialTab,
    });
    await settle();
    return vm;
  }
  beforeEach(() => {
    answers = {
      jobs: async () => ({ jobs: [job], profiles: [] }),
      partitions: async () => [],
      list: async () => ({ entries: [], truncated: false }),
      lock: async () => ({}),
    };
  });

  it.each(["verify", "files"])(
    "keeps the key session of an active job on close (%s)",
    async (tab) => {
      const vm = await recovery(tab);
      vm.session("2099-01-01T00:00:00Z");
      await settle();
      app.unmount();
      app = null;
      expect(calls("lock")).toHaveLength(0);
    },
  );

  it("locks the key at once on close without an active job", async () => {
    answers.jobs = async () => ({
      jobs: [{ ...job, status: "ready" }],
      profiles: [],
    });
    const vm = await recovery();
    vm.session("2099-01-01T00:00:00Z");
    await settle();
    app.unmount();
    app = null;
    expect(calls("lock")).toHaveLength(1);
  });

  it("polls on after an error, slower, and keeps the message of an action", async () => {
    const vm = await recovery();
    vm.error = "Only finished exports can be deleted.";
    answers.jobs = () => Promise.reject(refused(502, "Bad gateway"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls("jobs")).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls("jobs")).toHaveLength(2);
    expect(vm.stale).toBe("Bad gateway");
    answers.jobs = async () => ({
      jobs: [{ ...job, status: "ready" }],
      profiles: [],
    });
    await vi.advanceTimersByTimeAsync(25000);
    expect(vm.jobs[0].status).toBe("ready");
    expect(vm.stale).toBe("");
    expect(vm.error).toBe("Only finished exports can be deleted.");
  });

  it("sends an action confirmed during a poll and drops the older answer", async () => {
    const vm = await recovery();
    const slow = Promise.withResolvers();
    answers.jobs = () => slow.promise;
    await vi.advanceTimersByTimeAsync(5000);
    answers.delete_export = async () => ({});
    answers.jobs = async () => ({ jobs: [], profiles: [] });
    vm.deleteExport({ ...job, result: { format: "raw" } });
    confirm.ok();
    await settle();
    expect(calls("delete_export")).toHaveLength(1);
    slow.resolve({ jobs: [job], profiles: [] });
    await settle();
    expect(vm.jobs).toEqual([]);
  });

  it("clears the view when a poll finds the key locked", async () => {
    const vm = await recovery();
    answers.jobs = locked;
    await vi.advanceTimersByTimeAsync(5000);
    expect(vm.jobs).toEqual([]);
    expect(vm.error).toBe("Unlock this backup key first.");
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls("jobs")).toHaveLength(2);
  });

  it("queues and confirms a scrub while the key is locked", async () => {
    answers.jobs = locked;
    answers.scrub = async () => ({ ...job, action: "scrub", status: "queued" });
    const vm = await recovery();
    expect(vm.error).toBe("Unlock this backup key first.");
    vm.start("scrub");
    await settle();
    expect(calls("scrub")).toHaveLength(1);
    expect(vm.error).toBe("");
    expect(vm.notice).toContain("The scrub is queued.");
    expect(vm.busy).toBe(false);
  });

  it("starts a boot check without a time limit", async () => {
    answers.boot = async () => ({ ...job, action: "boot", status: "queued" });
    const vm = await recovery();
    vm.start("boot");
    await settle();
    expect(calls("boot")[0][1]).toEqual({});
  });

  it("opens the picture of the last boot check, not of a restore test", async () => {
    const boot = { ...job, action: "boot", status: "boot_verified" };
    answers.jobs = async () => ({
      jobs: [{ ...boot, id: "test", scheduled: true }, boot],
      profiles: [],
    });
    expect((await recovery("preview")).preview).toBe("j1");
  });

  it("sends nothing after it is closed", async () => {
    const vm = await recovery();
    app.unmount();
    app = null;
    http.post.mockClear();
    vm.start("scrub");
    await vi.advanceTimersByTimeAsync(60000);
    expect(calls("jobs")).toHaveLength(0);
  });
});
