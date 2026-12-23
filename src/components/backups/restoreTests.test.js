// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, proxyRefs, ssrContextKey } from "vue";
import { renderToString } from "vue/server-renderer";
import { createStore } from "vuex";
import { Quasar } from "quasar";
import BackupFleet from "./BackupFleet.vue";
import BackupOverview from "./BackupOverview.vue";
import BackupRestoreTests from "./BackupRestoreTests.vue";
import { backupOverview, verificationSummary } from "./backupOverview";
import {
  ALERT_KINDS,
  DEFAULTS,
  GROUPS,
  HINTS,
  NUMBERS,
  fieldLabel,
  needsReload,
  restoreTestState,
  restoreTestText,
} from "./backups";
import { jobColor, jobText } from "./recovery";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const stepUp = vi.hoisted(() => vi.fn());
const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/api/http", () => ({ endpoint: () => http }));
vi.mock("@/composables/accounts", () => ({ ensureConsoleStepUp: stepUp }));
vi.mock("@/utils/notify", () => ({ notifyError, notifySuccess: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const store = () =>
  createStore({
    state: { is_superuser: false },
    getters: { formatDate: () => (value) => value },
  });
function app(component, props) {
  const context = { req: { headers: {} } };
  const instance = createSSRApp(component, props);
  instance.use(Quasar, {}, context).use(store());
  return { instance, context };
}
function render(component, props) {
  const { instance, context } = app(component, props);
  return renderToString(instance, context);
}
// the script of a component without its lifecycle and template
async function script(component, props) {
  let vm;
  const { instance, context } = app({
    setup() {
      vm = proxyRefs(component.setup(props, { emit: vi.fn(), expose() {} }));
      return () => null;
    },
  });
  instance.provide(ssrContextKey, {});
  await renderToString(instance, context);
  return vm;
}

const passed = {
  id: "t1",
  image: "p1",
  point_at: "2026-12-20T01:00Z",
  result: "passed",
  reason: "started",
  detail: "",
  firmware: "uefi",
  controller: "virtio",
  accelerator: "kvm",
  duration_seconds: 120,
  started_at: "2026-12-21T02:00Z",
  finished_at: "2026-12-21T02:02Z",
  has_screenshot: true,
};
const REASONS = [
  "started",
  "no_signal",
  "restarts",
  "stopped",
  "too_slow",
  "no_boot_loader",
  "no_init",
  "restore_error",
  "damaged_block",
  "server_error",
  "interrupted",
  "missing_tools",
  "no_memory",
  "no_space",
  "method",
  "no_kvm",
  "storage_driver",
  "stop_code",
  "recovery",
  "ram_disk",
  "other_system",
  "architecture",
  "encrypted",
  "locked",
  "storage",
];

describe("restore test setting and texts", () => {
  it("is a field of its own group, off by default", () => {
    expect(DEFAULTS.restore_test_days).toBe(0);
    expect(NUMBERS.restore_test_days).toEqual([0, 90, "days"]);
    expect(HINTS.restore_test_days).toContain("0 = off");
    expect(fieldLabel("restore_test_days")).toBe("Restore test");
    expect(GROUPS.find((g) => g.label === "Restore test").keys).toEqual([
      "restore_test_days",
    ]);
    expect(ALERT_KINDS.restore_test_failed).toBe("Restore test failed");
  });

  it("has a text for every reason and prefers the server's own", () => {
    for (const reason of REASONS)
      expect(restoreTestText({ reason })).toMatch(/\.$/);
    const detail = "Install these packages on the server: mtools.";
    expect(restoreTestText({ reason: "missing_tools", detail })).toBe(detail);
    expect(
      restoreTestText({ reason: "restore_error", detail: "bad member" }),
    ).toBe(
      "The disk could not be rebuilt. A real restore would stop here too. bad member",
    );
  });

  it("separates off, not tested and a result", () => {
    expect(restoreTestState(null, 0)).toBeNull();
    expect(restoreTestState(null, 7).label).toBe("Not tested yet");
    expect(restoreTestState(passed, 0).label).toBe("Passed");
    expect(restoreTestState({ result: "not_possible" }).cls).toBe(
      "rmm-pill--neutral",
    );
  });

  it("keeps the tab reloading while a test runs", () => {
    expect(needsReload({ restore_test_running: true })).toBe(true);
    expect(needsReload({ restore_test_running: false })).toBe(false);
  });
});

describe("device overview", () => {
  const device = (extra, days = 7) => ({
    images: [{ id: "p2", status: "verified", created_at: "2026-12-22T01:00Z" }],
    storage: { configured: true },
    capability: { supported: true },
    ready: true,
    config: {},
    effective: { fields: { restore_test_days: { value: days } } },
    restore_tests: [],
    restore_test_running: false,
    ...extra,
  });
  const html = (info) =>
    render(BackupOverview, { info, summary: backupOverview(info) });

  it("shows the result with the date of the tested point to a viewer", async () => {
    expect(await html(device({ restore_tests: [passed] }))).toContain(
      "Restore test: Passed, point of 2026-12-20T01:00Z",
    );
    expect(await html(device())).toContain("Restore test: Not tested yet");
    expect(await html(device({ restore_test_running: true }))).toContain(
      "Restore test: running",
    );
    expect(await html(device({}, 0))).not.toContain("Restore test");
    expect(
      await html(
        device({ restore_tests: undefined, effective: { fields: {} } }),
      ),
    ).not.toContain("Restore test");
  });

  it("warns about a failed test only while the setting is on", () => {
    const failed = { restore_tests: [{ ...passed, result: "failed" }] };
    expect(backupOverview(device(failed)).health.label).toBe("Warning");
    expect(backupOverview(device(failed, 0)).health.label).toBe("Protected");
    const other = { restore_tests: [{ ...passed, result: "inconclusive" }] };
    expect(backupOverview(device(other)).health.label).toBe("Protected");
  });

  it("does not call an ended boot check pending", async () => {
    const info = device();
    const text = await render(BackupOverview, {
      info,
      summary: backupOverview(info),
      verification: verificationSummary([
        { action: "boot", status: "not_supported", result: {} },
      ]),
    });
    expect(text).not.toContain("Boot pending");
    expect(text).toContain("Blocks verified");
  });
});

describe("restore test list", () => {
  const list = (props) =>
    render(BackupRestoreTests, { agentId: "a1", tests: [passed], ...props });

  it("shows results, and screenshots only to who may restore", async () => {
    const html = await list({ canRestore: true });
    for (const text of [
      "2026-12-21T02:02Z",
      "2026-12-20T01:00Z",
      "Passed",
      "The system started.",
      "2m",
      "View screenshot",
      "It does not show that its",
    ])
      expect(html).toContain(text);
    expect(await list({ canRestore: false })).not.toContain("View screenshot");
    expect(
      await list({
        canRestore: true,
        tests: [{ ...passed, has_screenshot: false }],
      }),
    ).not.toContain("View screenshot");
  });

  it("tells off, not tested and running apart", async () => {
    expect(await list({ tests: [], days: 7 })).toContain("Not tested yet");
    expect(await list({ tests: [], days: 0 })).toContain("Off.");
    expect(await list({ tests: [], days: 7, running: true })).toContain(
      "is running",
    );
  });

  it("asks for the second factor and opens the image it gets", async () => {
    const vm = await script(BackupRestoreTests, {
      agentId: "a1",
      tests: [passed],
    });
    http.post
      .mockRejectedValueOnce({
        response: { status: 403, data: { stepup: true } },
      })
      .mockResolvedValueOnce({ screenshot: "iVBO" });
    stepUp.mockResolvedValue(true);
    await vm.view(passed);
    expect(stepUp).toHaveBeenCalledOnce();
    expect(http.post.mock.lastCall[0]).toBe("/a1/restore-tests/t1/screenshot/");
    expect(vm.shown).toEqual({ test: passed, shot: "iVBO" });
    expect(vm.busy).toBe("");
  });

  it("opens nothing on a cancelled prompt and names an error", async () => {
    const vm = await script(BackupRestoreTests, {
      agentId: "a1",
      tests: [passed],
    });
    http.post.mockRejectedValueOnce({
      response: { status: 403, data: { stepup: true } },
    });
    stepUp.mockResolvedValue(false);
    await vm.view(passed);
    expect(vm.shown).toBeNull();
    expect(notifyError).not.toHaveBeenCalled();
    http.post.mockRejectedValueOnce({
      response: { status: 404, data: { detail: "Not found." } },
    });
    await vm.view(passed);
    expect(vm.shown).toBeNull();
    expect(notifyError).toHaveBeenCalledWith("Not found.");
  });
});

describe("fleet", () => {
  it("has the column and filters by failed tests", async () => {
    const vm = await script(BackupFleet, {});
    expect(vm.columns.map((c) => c.name)).toContain("restore_test");
    http.get.mockResolvedValue({ rows: [], total: 0, counts: {} });
    vm.setState("restore_test_failed");
    expect(http.get.mock.lastCall[1].params.state).toBe("restore_test_failed");
    expect(await render(BackupFleet, {})).toContain("Restore test failed");
    expect(
      vm.testState({ restore_test: null, restore_test_days: 7 }).label,
    ).toBe("Not tested yet");
    expect(vm.testState({ restore_test: null })).toBeNull();
  });
});

describe("boot jobs", () => {
  const job = (status, result = {}) => ({ action: "boot", status, result });

  it("only a real failure is red", () => {
    expect(jobColor(job("boot_failed", { result: "failed" }))).toBe("negative");
    expect(jobColor(job("failed", { result: "inconclusive" }))).toBe("warning");
    expect(jobColor(job("boot_timeout"))).toBe("warning");
    for (const status of ["not_supported", "locked", "queued"])
      expect(jobColor(job(status))).toBe("grey-8");
    expect(jobColor({ action: "scrub", status: "failed" })).toBe("negative");
  });

  it("says why a queued check waits and why one ended", () => {
    expect(jobText(job("queued"))).toContain("running restore test");
    const detail = "Waits for a running restore test.";
    expect(jobText(job("queued", { detail }))).toBe(detail);
    expect(jobText({ ...job("queued"), action: "scrub" })).toBeUndefined();
    expect(
      jobText(job("boot_failed", { result: "failed", reason: "restarts" })),
    ).toBe("The system restarted again and again.");
    expect(jobText(job("failed", { detail: "Old job." }))).toBe("Old job.");
  });
});
