// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import { computed, reactive } from "vue";
import {
  backupLimits,
  protectionBody,
  storageOptions,
  DEFAULTS,
  EDITED,
  GROUPS,
  checkState,
  compressionText,
  fieldShown,
  fileCheckText,
  restoreChoice,
  restoreChoices,
  isVolumeMethod,
  layoutRows,
  deleteMessage,
  deletePointPrompt,
  deviceWins,
  enforcedText,
  lastEnvPerName,
  fieldMark,
  hookName,
  pointTime,
  scopeText,
  deviceSaveBody,
  dedupRatio,
  msText,
  pointMarks,
  pointRefusal,
  refusalText,
  stepUpText,
  keptByLabel,
  runThroughput,
  scrubCoverage,
  stageTimes,
  storageDiagnosis,
  ALERT_KINDS,
  HINTS,
  NUMBERS,
  reloadState,
  envText,
  moreDevicesText,
  needsReload,
  warningText,
  withoutKeptEnv,
  hookConfirmPath,
  hookState,
  hooksForSave,
  mergeLog,
  pollDecision,
  reloadForm,
  pointLabel,
  rangeText,
  reviewState,
  runProgress,
  scheduleDefaults,
  devicePayload,
  fieldErrors,
  fieldLabel,
  formFromEffective,
  originLabel,
  policyBody,
  policyDraft,
  scheduleSummary,
  syncLabel,
  syncState,
  valueText,
} from "@/components/backups/backups";
import { fmtBytes, NO_VALUE } from "@/utils/format";

const at = (iso) => `at ${iso}`;

describe("originLabel", () => {
  it.each([
    [{ level: "default", id: null, name: "Global default" }, "Global default"],
    [{ level: "global", id: 1, name: "Global default" }, "Global default"],
    [{ level: "client", id: 3, name: "Nordwind" }, "Client policy Nordwind"],
    [{ level: "site", id: 4, name: "HQ" }, "Site policy HQ"],
    [{ level: "group", id: 5, name: "Laptops" }, "Device group policy Laptops"],
    [
      { level: "tag", id: 6, name: "backup-laptops" },
      "Tag policy backup-laptops",
    ],
    [{ level: "assigned", id: 7, name: "DB" }, "Assigned devices policy DB"],
    [{ level: "device", id: null, name: "" }, "This device"],
    [null, NO_VALUE],
  ])("%j", (origin, text) => expect(originLabel(origin)).toBe(text));
});

describe("syncLabel", () => {
  const base = {
    config_version: 7,
    acked_version: 6,
    acked_at: null,
    pending_since: "2026-11-24T09:00:00Z",
    offline: false,
    errors: [],
  };
  it("pending names why", () => {
    expect(syncLabel({ ...base, state: "pending" }, at)).toBe(
      "Settings version 7 waits for the device since at 2026-11-24T09:00:00Z: not yet polled.",
    );
    expect(
      syncLabel(
        { ...base, state: "pending", offline: true, pending_since: null },
        at,
      ),
    ).toBe("Settings version 7 waits for the device: device offline.");
  });
  it("synced, error and legacy", () => {
    expect(
      syncLabel(
        { ...base, state: "synced", acked_at: "2026-11-24T09:01:00Z" },
        at,
      ),
    ).toBe(
      "Settings version 7 is applied on the device since at 2026-11-24T09:01:00Z.",
    );
    expect(syncLabel({ ...base, state: "error" }, at)).toBe(
      "The device refused settings version 7 and keeps its previous settings.",
    );
    expect(syncLabel({ ...base, state: "legacy" }, at)).toMatch(/^Older agent/);
    expect(syncLabel(null, at)).toBe("");
  });
  it("state pills", () => {
    expect(syncState("error").label).toBe("Refused");
    expect(syncState("").label).toBe(NO_VALUE);
  });
});

describe("scheduleSummary", () => {
  it.each([
    [{ kind: "none" }, "Manual only"],
    [undefined, "Manual only"],
    [{ kind: "daily", time: "02:30" }, "Daily at 02:30"],
    [{ kind: "interval", hours: 1 }, "Every hour"],
    [{ kind: "interval", hours: 6 }, "Every 6 hours"],
    [{ kind: "cron", expr: "0 3 * * 1-5" }, "Cron 0 3 * * 1-5"],
    [
      { kind: "calendar", frequency: "daily", run_time: "01:00" },
      "Daily at 01:00",
    ],
    [
      {
        kind: "calendar",
        frequency: "weekly",
        run_time: "01:00",
        weekdays: [0, 4],
      },
      "Weekly on Mon, Fri at 01:00",
    ],
    [
      {
        kind: "calendar",
        frequency: "monthly",
        run_time: "01:00",
        month_day: 15,
      },
      "Monthly on day 15 at 01:00",
    ],
    [
      {
        kind: "calendar",
        frequency: "monthly",
        run_time: "01:00",
        month_day: null,
        month_week: -1,
        month_weekday: 6,
      },
      "Monthly on the last Sun at 01:00",
    ],
    [
      {
        kind: "calendar",
        frequency: "once",
        run_time: "01:00",
        dates: ["2026-12-24"],
      },
      "Once on 2026-12-24 at 01:00",
    ],
  ])("%j", (schedule, text) => expect(scheduleSummary(schedule)).toBe(text));
});

describe("fieldLabel and valueText", () => {
  it("labels known fields and passes unknown keys", () => {
    expect(fieldLabel("auto_setup")).toBe("Automatic setup");
    expect(fieldLabel("encryption")).toBe("Encryption");
    expect(fieldLabel("proposed_hash")).toBe("Proposed hash");
  });
  it.each([
    ["target", 2, "nordwind-nas"],
    ["target", 9, "Target 9"],
    ["keep_awake", false, "Off"],
    ["volumes", ["/data", "D:"], "/data, D:"],
    ["volumes", [], NO_VALUE],
    [
      "hooks",
      [
        { phase: "pre-backup", script_id: 1, script_name: "Dump DB" },
        { phase: "post-backup", script_id: 4, script_name: "" },
      ],
      "Before the backup: Dump DB\nAfter the backup, always: Script 4",
    ],
    ["timezone", "", NO_VALUE],
    ["keep_last", 0, "0"],
    ["gfs", { hourly: 0, daily: 7, weekly: 4 }, "daily 7, weekly 4"],
    ["gfs", { hourly: 0, daily: 0 }, "No tiers"],
    ["throttle", { default_kbps: 0, rules: [{}] }, "Unlimited, 1 rules"],
  ])("%s %j", (key, value, text) =>
    expect(
      valueText(key, value, [
        { id: 1, name: "images" },
        { id: 2, name: "nordwind-nas" },
      ]),
    ).toBe(text),
  );
});

describe("devicePayload", () => {
  const fields = {
    target: { value: 1, locked: true },
    compression_level: { value: 6, locked: false },
    schedule: { value: { kind: "none" }, locked: false },
    volumes: { value: ["/a", "/b"], locked: false },
  };
  it("sends only changed, unlocked fields", () => {
    const form = formFromEffective(fields);
    expect(devicePayload(form, fields)).toEqual({ set: {}, reset: [] });
    form.target = 2;
    form.volumes = ["/b", "/a"];
    form.schedule = { kind: "daily", time: "03:00" };
    expect(devicePayload(form, fields)).toEqual({
      set: { schedule: { kind: "daily", time: "03:00" } },
      reset: [],
    });
  });
  it("a reset stays unless the field was edited again", () => {
    const form = formFromEffective(fields);
    expect(devicePayload(form, fields, ["compression_level"])).toEqual({
      set: {},
      reset: ["compression_level"],
    });
    form.compression_level = 3;
    expect(devicePayload(form, fields, ["compression_level"])).toEqual({
      set: { compression_level: 3 },
      reset: [],
    });
  });
  it("the form is a copy of the effective values, also of reactive ones", () => {
    const form = formFromEffective(reactive(fields));
    form.volumes.push("/c");
    expect(fields.volumes.value).toEqual(["/a", "/b"]);
  });
});

describe("policyBody", () => {
  const draft = {
    name: " Laptops ",
    scope: "group",
    client: 3,
    site: 4,
    group: 5,
    tag: 6,
    priority: "10",
    config: { target: 2, keep_last: 7 },
    enforced: ["target", "auto_setup", "keep_last"],
    agents: ["abc"],
  };
  it("keeps only the key of its scope and enforced fields it sets", () => {
    expect(policyBody(draft)).toEqual({
      name: "Laptops",
      scope: "group",
      client: null,
      site: null,
      group: 5,
      tag: null,
      priority: 10,
      config: { target: 2, keep_last: 7 },
      enforced: ["target"],
    });
  });
  it("sends agents only for assigned policies", () => {
    const body = policyBody({ ...draft, scope: "assigned", priority: "" });
    expect(body.agents).toEqual(["abc"]);
    expect(body.priority).toBe(0);
    expect([body.client, body.site, body.group, body.tag]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("fieldErrors", () => {
  it("flattens config and set errors with field labels", () => {
    expect(
      fieldErrors({
        fields: {
          config: { target: ["Unknown setting."] },
          enforced: "Enforce only settings this policy sets.",
        },
        message: "x",
      }),
    ).toEqual([
      "Backup target: Unknown setting.",
      "Enforced: Enforce only settings this policy sets.",
    ]);
  });
  it("falls back to the message", () => {
    expect(fieldErrors({ fields: {}, message: "Not allowed." })).toEqual([
      "Not allowed.",
    ]);
  });
});

describe("rangeText", () => {
  it.each([
    [
      { days: [1, 2, 3, 4, 5], start: "22:00", end: "06:00" },
      "Mon-Fri 22:00 to 06:00 next day",
    ],
    [{ days: [6, 7], start: "08:00", end: "18:00" }, "Sat, Sun 08:00 to 18:00"],
    [{ days: [3, 1], start: "01:00", end: "01:00" }, "Mon, Wed, whole day"],
    [
      { days: [1, 2, 3, 5, 6, 7], start: "00:00", end: "05:30" },
      "Mon-Wed, Fri-Sun 00:00 to 05:30",
    ],
    [
      { days: [1, 2, 3, 4, 5, 6, 7], start: "23:30", end: "00:30" },
      "Every day 23:30 to 00:30 next day",
    ],
  ])("%j", (range, text) => expect(rangeText(range)).toBe(text));
});

describe("pointLabel", () => {
  const point = {
    trigger: "schedule",
    native: { method: "linux-files-v1" },
    verified_at: "2026-11-24T09:00:00Z",
    size: 3 * 1024 ** 3,
    new_bytes: 1024 ** 3,
  };
  it("names trigger, method and the stored bytes", () => {
    expect(pointLabel(point)).toBe(
      "Scheduled · Linux live backup · full part list, 1.0 GB new, 2.0 GB reused",
    );
  });
  it("leaves out the bytes before verification and names offline images", () => {
    expect(pointLabel({ ...point, trigger: "event", verified_at: null })).toBe(
      "Event · Linux live backup",
    );
    expect(pointLabel({ native: null, verified_at: "x" })).toBe(
      "Manual · Offline disk image",
    );
  });
});

describe("runs", () => {
  it("progress only with an expected total", () => {
    expect(runProgress({ bytes_read: 50, expected_bytes: 200 })).toBe(0.25);
    expect(runProgress({ bytes_read: 300, expected_bytes: 200 })).toBe(1);
    expect(runProgress({ bytes_read: 50, expected_bytes: null })).toBeNull();
    expect(runProgress()).toBeNull();
  });
  it("mergeLog appends from the next index and marks dropped lines", () => {
    let log = { lines: [], next: 0 };
    log = mergeLog(log, { log: ["a", "b"], log_start: 0 });
    expect(log).toEqual({ lines: ["a", "b"], next: 2 });
    log = mergeLog(log, { log: ["c"], log_start: 0 });
    expect(log).toEqual({ lines: ["a", "b", "c"], next: 3 });
    log = mergeLog(log, { log: ["x"], log_start: 10 });
    expect(log).toEqual({
      lines: ["a", "b", "c", "(7 earlier lines dropped)", "x"],
      next: 11,
    });
    expect(mergeLog(log, { log: [], log_start: 0 })).toEqual(log);
    expect(
      mergeLog(
        { lines: ["a", "b"], next: 2 },
        { log: ["c"], log_start: 0 },
        2,
        2,
      ).lines,
    ).toEqual(["b", "c"]);
  });
});

describe("schedules and hooks", () => {
  it.each(["none", "daily", "interval", "calendar", "cron"])(
    "a new %s schedule summarises",
    (kind) =>
      expect(scheduleSummary(scheduleDefaults(kind))).not.toMatch(/undefined/),
  );
  it("every edited field has a builtin default except target", () => {
    expect(EDITED.filter((key) => !(key in DEFAULTS))).toEqual(["target"]);
  });
  it("hookState tells a changed from a deleted script", () => {
    const suspended = [
      { script_id: 1, name: "Dump DB", sha256: "ab" },
      { script_id: 2, name: "", sha256: "" },
    ];
    expect(hookState({ script_id: 1 }, suspended)).toBe("changed");
    expect(hookState({ script_id: 2 }, suspended)).toBe("deleted");
    expect(hookState({ script_id: 3 }, suspended)).toBe("");
  });
});

describe("reviewState", () => {
  const device = {
    capability: {
      supported: true,
      native: { method: "linux-files-v1" },
      reason: "Ready.",
    },
    storage: { configured: true, problem: "" },
    ready: true,
    not_ready_reason: "",
  };
  it("a capable, ready device on configured storage passes", () => {
    expect(reviewState(device)).toEqual({ ready: true, reason: "" });
  });
  it("names the first reason it is not", () => {
    expect(
      reviewState({
        ...device,
        ready: false,
        not_ready_reason: "The agent has no active identity.",
      }),
    ).toEqual({ ready: false, reason: "The agent has no active identity." });
    expect(
      reviewState({
        ...device,
        capability: { supported: false, reason: "Not on FreeBSD." },
      }),
    ).toEqual({
      ready: false,
      noSource: true,
      reason: "No native backup source: Not on FreeBSD.",
    });
    expect(
      reviewState({ ...device, storage: { configured: false, problem: "" } })
        .reason,
    ).toBe("System images are not set up on this server yet.");
    expect(reviewState({ error: "Not allowed." })).toEqual({
      ready: false,
      reason: "Not allowed.",
    });
    expect(reviewState(undefined).ready).toBe(false);
  });
});

describe("policyDraft", () => {
  const row = {
    id: 4,
    name: "DB servers",
    scope: "assigned",
    client: null,
    site: null,
    group: null,
    tag: null,
    priority: 0,
    config: { keep_last: 7 },
    enforced: [],
    agents: ["a", "b"],
  };
  it("a new policy from a device starts assigned with its settings", () => {
    const draft = policyDraft(null, {
      agentId: "c",
      config: { compression: "none" },
    });
    expect(draft).toMatchObject({
      scope: "assigned",
      agents: ["c"],
      config: { compression: "none" },
    });
  });
  it("a device joins an existing assignment once", () => {
    expect(policyDraft(row, { agentId: "b" }).agents).toEqual(["a", "b"]);
    expect(policyDraft(row, { agentId: "c" }).agents).toEqual(["a", "b", "c"]);
  });
  it("a new policy without a device starts as a client policy, copies the row", () => {
    expect(policyDraft(null).scope).toBe("client");
    const draft = policyDraft(row);
    draft.config.keep_last = 1;
    expect(row.config.keep_last).toBe(7);
  });
});

describe("review fixes", () => {
  const masked = {
    key: "a1b2c3d4",
    script_id: 12,
    phase: "pre-backup",
    timeout: 300,
    on_fail: "abort",
    args_count: 2,
    env_vars: [
      { name: "PGPASS", value: "", has_value: true },
      { name: "EMPTY", value: "", has_value: false },
    ],
  };
  it("masked hooks go back with kept values, never with a guessed one", () => {
    expect(
      hooksForSave([
        { ...masked, env_vars: [...masked.env_vars, "NEW=1"] },
        { script_id: 3, phase: "post-backup", args: [], env_vars: ["A=b"] },
      ]),
    ).toEqual([
      {
        key: "a1b2c3d4",
        script_id: 12,
        phase: "pre-backup",
        timeout: 300,
        on_fail: "abort",
        env_vars: [{ name: "PGPASS" }, "EMPTY=", "NEW=1"],
      },
      { script_id: 3, phase: "post-backup", args: [], env_vars: ["A=b"] },
    ]);
    expect(masked.env_vars.map(envText)).toEqual([
      "PGPASS (value kept)",
      "EMPTY=",
    ]);
  });
  it("a policy PUT keeps untouched hooks and sends edited ones", () => {
    const stored = { config: { hooks: [masked] } };
    const draft = {
      name: "DB",
      scope: "global",
      priority: 0,
      config: { hooks: [masked] },
      enforced: ["hooks"],
      agents: [],
    };
    const kept = policyBody(draft, stored);
    expect(kept.keep_hooks).toBe(true);
    expect(kept.config.hooks[0].env_vars[0]).toEqual({ name: "PGPASS" });
    expect(kept.enforced).toEqual(["hooks"]);
    const edited = policyBody(
      { ...draft, config: { hooks: [{ ...masked, timeout: 60 }] } },
      stored,
    );
    expect(edited.keep_hooks).toBeUndefined();
    expect(policyBody(draft, null).keep_hooks).toBeUndefined();
  });
  it("list-shaped and index-keyed errors read as paths", () => {
    expect(
      fieldErrors({
        fields: {
          config: {
            hooks: [{}, { script_id: ["This script does not exist."] }],
            volumes: { 1: ["Not an absolute path."] },
          },
          name: "This field may not be blank.",
        },
        message: "x",
      }),
    ).toEqual([
      "Hooks 2, Script: This script does not exist.",
      "Extra volumes 2: Not an absolute path.",
      "Name: This field may not be blank.",
    ]);
    expect(
      fieldErrors({
        fields: { set: { target: ["Enforced by backup policy Nordwind."] } },
        message: "x",
      }),
    ).toEqual(["Backup target: Enforced by backup policy Nordwind."]);
  });
  it("an overlapping log reply adds only the new lines", () => {
    const log = { lines: ["a", "b", "c"], next: 3 };
    expect(mergeLog(log, { log: ["b", "c", "d"], log_start: 0 }, 1)).toEqual({
      lines: ["a", "b", "c", "d"],
      next: 4,
    });
    expect(mergeLog(log, { log: ["b", "c"], log_start: 0 }, 1)).toEqual(log);
  });
  it("the poll decision", () => {
    expect(pollDecision(true, { status: "running" })).toBe("again");
    expect(pollDecision(true, { status: "succeeded" })).toBe("ended");
    expect(pollDecision(false, { status: "failed" })).toBe("stop");
    expect(pollDecision(true, null, 404)).toBe("ended");
    expect(pollDecision(false, null, 403)).toBe("ended");
    expect(pollDecision(true, null, 502)).toBe("again");
    expect(pollDecision(false, null, 502)).toBe("stop");
  });
  it("a reload keeps unsaved edits on top of the new values", () => {
    const fields = {
      keep_last: { value: 3 },
      compression: { value: "gzip" },
    };
    expect(reloadForm(fields, { keep_last: 9 })).toEqual({
      keep_last: 9,
      compression: "gzip",
    });
    expect(reloadForm(fields, null)).toEqual({
      keep_last: 3,
      compression: "gzip",
    });
  });
  it("a suspended hook is confirmed where its pin lives", () => {
    expect(
      hookConfirmPath({ origin: { level: "device", id: null } }, "ag1"),
    ).toBe("/agents/ag1/hooks/confirm/");
    expect(hookConfirmPath({ origin: { level: "tag", id: 7 } }, "ag1")).toBe(
      "/policies/7/hooks/confirm/",
    );
    expect(hookConfirmPath({}, "ag1")).toBe("/agents/ag1/hooks/confirm/");
  });
});

describe("interop fixes", () => {
  it("the tab reloads while a point waits for its run", () => {
    const waiting = {
      sync: { state: "synced" },
      active_run: null,
      images: [{ status: "waiting" }],
    };
    expect(needsReload(waiting)).toBe(true);
    expect(needsReload({ ...waiting, active_run: { id: "r" } })).toBe(false);
    expect(needsReload({ ...waiting, images: [{ status: "verified" }] })).toBe(
      false,
    );
    expect(needsReload({ sync: { state: "pending" }, images: [] })).toBe(true);
    expect(needsReload(null)).toBe(false);
  });
  it("a new policy from a device drops env entries without a value", () => {
    const hooks = [
      {
        key: "k1",
        script_id: 1,
        env_vars: [
          { name: "PGPASS", value: "", has_value: true },
          { name: "E", value: "", has_value: false },
          "A=b",
        ],
      },
    ];
    expect(withoutKeptEnv(hooks)).toEqual({
      hooks: [
        {
          key: "k1",
          script_id: 1,
          env_vars: [{ name: "E", value: "", has_value: false }, "A=b"],
        },
      ],
      names: ["PGPASS"],
    });
    const draft = policyDraft(null, { agentId: "c", config: { hooks } });
    expect(draft.config.hooks[0].env_vars).toHaveLength(2);
    expect(
      policyDraft({ name: "DB", config: { hooks }, agents: [] }).config.hooks[0]
        .env_vars,
    ).toHaveLength(3);
  });
  it("a warning without detail names its code", () => {
    expect(warningText({ code: "smart", detail: "" })).toBe("SMART warning");
    expect(warningText({ code: "x", detail: "" })).toBe("Warning");
    expect(warningText({ code: "hook", detail: "Hook Dump failed." })).toBe(
      "Hook Dump failed.",
    );
  });
  it("an assigned policy with devices cannot be deleted yet", () => {
    expect(
      deleteMessage({ scope: "assigned", agents: ["a"], reach: 1 }).canDelete,
    ).toBe(false);
    expect(deleteMessage({ scope: "assigned", agents: [], reach: 0 })).toEqual({
      canDelete: true,
      message: "0 devices follow the level below again.",
    });
    expect(deleteMessage({ scope: "tag", agents: [], reach: 1 }).message).toBe(
      "1 device follows the level below again.",
    );
  });
});

describe("moreDevicesText", () => {
  it("closes a capped warning list", () => {
    expect(moreDevicesText(0)).toBe("");
    expect(moreDevicesText(1)).toBe("and 1 more device");
    expect(moreDevicesText(37)).toBe("and 37 more devices");
  });
});

describe("device reload and save", () => {
  const old = {
    keep_last: { value: 3, locked: false },
    target: { value: 1, locked: false },
  };
  it("a reload keeps edits and resets, minus fields it locked", () => {
    const fields = {
      keep_last: { value: 5, locked: false },
      target: { value: 2, locked: true },
    };
    const form = { keep_last: 9, target: 4 };
    expect(reloadState(old, form, ["target"], fields)).toEqual({
      form: { keep_last: 9, target: 2 },
      resets: ["target"],
    });
  });
  it("a clean form, a first load or another device takes the new values", () => {
    const fields = { keep_last: { value: 5 }, target: { value: 2 } };
    expect(reloadState(old, { keep_last: 3, target: 1 }, [], fields)).toEqual({
      form: { keep_last: 5, target: 2 },
      resets: [],
    });
    expect(reloadState(undefined, { keep_last: 9 }, ["x"], fields)).toEqual({
      form: { keep_last: 5, target: 2 },
      resets: [],
    });
  });
  it("the device save sends masked hooks with kept values", () => {
    const hooks = [
      {
        key: "k1",
        script_id: 12,
        args_count: 1,
        env_vars: [{ name: "PGPASS", value: "", has_value: true }],
      },
    ];
    expect(deviceSaveBody({ set: { hooks }, reset: [] }, [])).toEqual({
      set: {
        hooks: [{ key: "k1", script_id: 12, env_vars: [{ name: "PGPASS" }] }],
      },
      reset: [],
    });
    const plain = deviceSaveBody({ set: { keep_last: 2 }, reset: ["gfs"] }, []);
    expect(plain).toEqual({ set: { keep_last: 2 }, reset: ["gfs"] });
  });
});

describe("browser test fixes", () => {
  it("B1: the delete prompt reads the tab's computed formatter", () => {
    const formatDate = computed(() => (iso) => `at ${iso}`);
    expect(
      deletePointPrompt(
        { id: "e875", status: "failed", created_at: "c", snapshot_at: "s" },
        formatDate,
      ),
    ).toEqual({
      title: "Delete system image?",
      message: "at s · failed · e875",
    });
  });
  it("B5: scope and script names from the answer, else kind and id", () => {
    const row = { scope: "client", client: 3, priority: 0, agents: [] };
    expect(scopeText({ ...row, scope_name: "Sued" })).toBe("Sued");
    expect(scopeText(row)).toBe("Client 3");
    expect(
      scopeText({ scope: "tag", tag: 6, priority: 10, scope_name: "laptops" }),
    ).toBe("laptops · priority 10");
    expect(scopeText({ scope: "global", priority: 0, scope_name: "" })).toBe(
      "Every device",
    );
    expect(hookName({ script_id: 1, script_name: "acc-pre-backup" })).toBe(
      "acc-pre-backup",
    );
    expect(hookName({ script_id: 1 }, [{ id: 1, name: "From list" }])).toBe(
      "From list",
    );
    expect(hookName({ script_id: 1, script_name: "" })).toBe("Script 1");
  });
  it("B6: a device without a native source is marked", () => {
    expect(
      reviewState({
        capability: { supported: true, native: null, reason: "" },
      }),
    ).toEqual({
      ready: false,
      noSource: true,
      reason: "No native backup source.",
    });
  });
  it("B7: names the levels a lock binds", () => {
    expect(enforcedText("client")).toBe(
      "Enforced settings cannot be changed by site, group, tag or assigned policies or on a device.",
    );
    expect(enforcedText("assigned")).toBe(
      "Enforced settings cannot be changed on a device.",
    );
  });
  it("B8: marks a field edited or reset since the save", () => {
    const pending = { set: { quota_bytes: 10 }, reset: ["keep_last"] };
    expect(fieldMark("quota_bytes", pending)).toBe("changed");
    expect(fieldMark("keep_last", pending)).toBe("reset");
    expect(fieldMark("gfs", pending)).toBe("");
    expect(fieldMark("gfs", null)).toBe("");
  });
  it("B9: a point is shown at its snapshot time", () => {
    expect(pointTime({ created_at: "c", snapshot_at: "s" })).toBe("s");
    expect(pointTime({ created_at: "c", snapshot_at: null })).toBe("c");
  });
});

describe("policy review and hook edits", () => {
  it("a typed value replaces the kept entry of that name", () => {
    expect(
      lastEnvPerName([{ name: "TOKEN", has_value: true }, "TOKEN=new"]),
    ).toEqual(["TOKEN=new"]);
    expect(lastEnvPerName(["B=1", "TOKEN=old", "A=2", "TOKEN=new"])).toEqual([
      "B=1",
      "A=2",
      "TOKEN=new",
    ]);
    const kept = { name: "PGPASS", has_value: true };
    expect(lastEnvPerName(["A=1", kept, "B=2"])).toEqual(["A=1", kept, "B=2"]);
  });
  it("names the settings the device sets over this policy", () => {
    const reply = {
      overrides: { schedule: {}, keep_last: 1, target: 2, smart: "off" },
      effective: {
        fields: {
          schedule: { origin: { level: "device" } },
          keep_last: { origin: { level: "device" } },
          target: { origin: { level: "device" } },
          compression: { origin: { level: "client", id: 3 } },
          // locked by the assigned policy the device is in now
          smart: { origin: { level: "assigned", id: 7 }, locked: true },
        },
      },
    };
    const draft = {
      config: {
        schedule: {},
        keep_last: 3,
        target: 1,
        compression: "gzip",
        smart: "warn",
      },
      enforced: ["target"],
    };
    expect(deviceWins(draft, reply)).toEqual([
      "schedule",
      "keep_last",
      "smart",
    ]);
    // a client policy that locks the setting keeps the device value out
    reply.effective.fields.smart.origin.level = "client";
    expect(deviceWins(draft, reply)).toEqual(["schedule", "keep_last"]);
    expect(deviceWins(draft, { error: "x" })).toEqual([]);
    expect(deviceWins(draft, undefined)).toEqual([]);
  });
  it("a new policy from a device with hidden hooks does not set hooks", () => {
    const hooks = [{ script_id: 1, args_count: 2, env_vars: [] }];
    expect(
      policyDraft(null, { agentId: "c", config: { hooks, keep_last: 2 } })
        .config,
    ).toEqual({ hold_days: 7, keep_last: 2 });
    expect(
      policyDraft(null, {
        agentId: "c",
        config: { hooks: [{ script_id: 1, args: [], env_vars: [] }] },
      }).config.hooks,
    ).toHaveLength(1);
  });
});

describe("Windows VSS points", () => {
  const SYSTEM = "6a3c2b1d-0e9f-4a8b-9c7d-5e4f3a2b1c0d";
  const DATA = "f1e2d3c4-b5a6-4978-8a9b-0c1d2e3f4a5b";
  const native = {
    method: "windows-vss-volumes-v1",
    layout_summary: {
      firmware: "uefi",
      disks: [
        {
          guid: SYSTEM,
          system: true,
          style: "gpt",
          size: 68719476736,
          sector_size: 512,
          partitions: [
            {
              number: 1,
              role: "esp",
              fs: "FAT32",
              mount: "",
              length: 209715200,
              imaged: true,
            },
            {
              number: 2,
              role: "msr",
              fs: "",
              mount: "",
              length: 16777216,
              imaged: false,
            },
            {
              number: 3,
              role: "windows",
              fs: "NTFS",
              mount: "C:",
              length: 67000000000,
              imaged: true,
            },
            {
              number: 4,
              role: "recovery",
              fs: "NTFS",
              mount: "",
              length: 700000000,
              imaged: true,
            },
          ],
        },
        {
          guid: DATA,
          system: false,
          style: "gpt",
          size: 1000204886016,
          sector_size: 512,
          partitions: [
            {
              number: 2,
              role: "data",
              fs: "NTFS",
              mount: "D:",
              length: 999000000000,
              imaged: true,
            },
            {
              number: 3,
              role: "future",
              fs: "ReFS",
              mount: "E:",
              length: 1000000,
              imaged: false,
            },
          ],
        },
      ],
    },
  };

  it("labels the method", () => {
    expect(pointLabel({ trigger: "schedule", native })).toBe(
      "Scheduled · Windows volumes (VSS)",
    );
  });
  it("treats files and VSS as volume methods", () => {
    expect(isVolumeMethod("linux-files-v1")).toBe(true);
    expect(isVolumeMethod("windows-vss-volumes-v1")).toBe(true);
    expect(isVolumeMethod("windows-wbadmin-tar-v1")).toBe(false);
    expect(isVolumeMethod("linux-offline-disk-v1")).toBe(false);
    expect(isVolumeMethod(undefined)).toBe(false);
  });
  it("lists one layout row per partition with role and imaged flag", () => {
    const rows = layoutRows(native);
    expect(rows.map((row) => [row.disk, row.number, row.role])).toEqual([
      [SYSTEM, 1, "EFI system"],
      [SYSTEM, 2, "Microsoft reserved"],
      [SYSTEM, 3, "Windows"],
      [SYSTEM, 4, "Recovery"],
      [DATA, 2, "Data"],
      [DATA, 3, "future"],
    ]);
    expect(rows.map((row) => row.imaged)).toEqual([
      true,
      false,
      true,
      true,
      true,
      false,
    ]);
    expect(rows[1]).toEqual({
      disk: SYSTEM,
      system: true,
      number: 2,
      role: "Microsoft reserved",
      fs: "",
      mount: "",
      size: 16777216,
      imaged: false,
    });
    expect(rows[4]).toMatchObject({ system: false, fs: "NTFS", mount: "D:" });
  });
  it("has no layout rows without a summary", () => {
    expect(layoutRows(null)).toEqual([]);
    expect(layoutRows({ method: "linux-files-v1" })).toEqual([]);
    expect(layoutRows({ layout_summary: { disks: [] } })).toEqual([]);
    expect(
      layoutRows({ layout_summary: { disks: [{ guid: SYSTEM }] } }),
    ).toEqual([]);
  });
  it("words the file check", () => {
    expect(fileCheckText({ files: 32, eligible: 1234 })).toBe(
      "32 files checked against the snapshot",
    );
    expect(fileCheckText({ files: 1, eligible: 1 })).toBe(
      "1 file checked against the snapshot",
    );
    expect(fileCheckText({ files: 0, eligible: 0 })).toBe(
      "No file was eligible for the file check",
    );
  });
  it("names the zstd codec of VSS points", () => {
    expect(compressionText({ compression: "zstd", compression_level: 3 })).toBe(
      "Zstandard (level 3)",
    );
    expect(compressionText({ compression: "gzip", compression_level: 6 })).toBe(
      "Gzip (level 6)",
    );
    expect(compressionText({ compression: "none", compression_level: 0 })).toBe(
      "Uncompressed",
    );
  });
  it("adds the Windows settings with defaults and labels", () => {
    expect(GROUPS.find((group) => group.label === "Windows").keys).toEqual([
      "exclude_paging_files",
      "vss_writer_failure",
    ]);
    expect(DEFAULTS.exclude_paging_files).toBe(true);
    expect(DEFAULTS.vss_writer_failure).toBe("warn");
    expect(fieldLabel("vss_writer_failure")).toBe("When a VSS writer fails");
    expect(fieldLabel("exclude_paging_files")).toBe("Leave out paging files");
    expect(valueText("exclude_paging_files", false)).toBe("Off");
  });
  it("shows a manual check without a step that blocks nothing as a note", () => {
    const osFamily = {
      id: "win.os_family",
      state: "manual",
      blocking: false,
      detail: "Windows build 26300 has no recorded lab proof yet.",
    };
    expect(checkState(osFamily).label).toBe("Note");
    expect(checkState({ ...osFamily, fix: "Do this." }).label).toBe(
      "Manual step",
    );
    expect(checkState({ ...osFamily, blocking: true }).label).toBe(
      "Manual step",
    );
    expect(checkState({ state: "ok" }).label).toBe("Passed");
    expect(checkState({ state: "odd" })).toEqual({
      label: "odd",
      icon: "help",
      color: "grey",
    });
  });
  it("offers the system disk and backed-up volumes of other disks", () => {
    const GIB = 1024 ** 3;
    const point = {
      size: 68719476736,
      sector_size: 512,
      min_target_size: 68719493120,
      layout_summary: {
        disks: [
          native.layout_summary.disks[0],
          {
            guid: DATA,
            system: false,
            sector_size: 512,
            partitions: [
              { number: 1, mount: "", length: GIB, imaged: true },
              { number: 2, mount: "D:", length: 100 * GIB, imaged: true },
              { number: 3, mount: "E:", length: GIB, imaged: false },
            ],
          },
          {
            guid: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
            system: false,
            sector_size: 4096,
            partitions: [
              { number: 1, mount: "F:", length: 2 * GIB, imaged: true },
            ],
          },
        ],
      },
    };
    const system = {
      label: "System disk",
      mount: "",
      sector_size: 512,
      min_size: 68719493120,
    };
    expect(restoreChoices(point)).toEqual([
      system,
      {
        label: `Volume D:, ${fmtBytes(100 * GIB)}`,
        mount: "D:",
        sector_size: 512,
        min_size: 100 * GIB + 2 * 1024 ** 2,
      },
      {
        label: `Volume F:, ${fmtBytes(2 * GIB)}`,
        mount: "F:",
        sector_size: 4096,
        min_size: 2 * GIB + 2 * 1024 ** 2,
      },
    ]);
    // only the system disk: no other choice
    const systemOnly = {
      ...point,
      layout_summary: { disks: [native.layout_summary.disks[0]] },
    };
    expect(restoreChoices(systemOnly)).toEqual([system]);
    // no summary (not a VSS point): the system entry from the point itself
    expect(restoreChoices({ ...point, layout_summary: undefined })).toEqual([
      system,
    ]);
    expect(restoreChoices(undefined)).toHaveLength(1);
    // the grant writes the chosen entry, the system disk unless a volume is known
    expect(restoreChoice(point, "")).toEqual(system);
    expect(restoreChoice(point, "F:")).toMatchObject({
      mount: "F:",
      sector_size: 4096,
    });
    expect(restoreChoice(point, "E:")).toEqual(system);
    expect(restoreChoice(undefined, "D:").label).toBe("System disk");
  });
  it("shows the Windows settings of a device form only on Windows", () => {
    expect(fieldShown("exclude_paging_files", true)).toBe(true);
    expect(fieldShown("vss_writer_failure", true)).toBe(true);
    expect(fieldShown("exclude_paging_files", false)).toBe(false);
    expect(fieldShown("vss_writer_failure", false)).toBe(false);
    expect(fieldShown("keep_awake", false)).toBe(true);
  });
});

describe("point protection", () => {
  const formatDate = computed(() => (iso) => `at ${iso}`);
  const verified = {
    id: "e875",
    status: "verified",
    created_at: "c",
    snapshot_at: "s",
  };
  it("the delete prompt of a verified point names the delay", () => {
    expect(deletePointPrompt(verified, formatDate, 24).message).toBe(
      "at s · verified · e875. The point is deleted after 24 hours. Until then it stays restorable and the deletion can be cancelled.",
    );
    expect(deletePointPrompt(verified, formatDate, 1).message).toMatch(
      "deleted after 1 hour.",
    );
    expect(deletePointPrompt(verified, formatDate, null).message).toMatch(
      "deleted after the deletion delay.",
    );
  });
  it("marks a running lock and an open abnormal change", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(pointMarks({}, now)).toEqual({
      locked: false,
      worm: false,
      suspicious: false,
    });
    expect(
      pointMarks(
        {
          locked_until: "2026-12-20T00:00:00Z",
          delete_after: "2026-12-15T12:00:00Z",
          suspicious_at: "2026-12-14T10:00:00Z",
          acknowledged_at: null,
        },
        now,
      ),
    ).toEqual({ locked: true, worm: false, suspicious: true });
    expect(
      pointMarks(
        {
          locked_until: "2026-12-01T00:00:00Z",
          suspicious_at: "2026-12-14T10:00:00Z",
          acknowledged_at: "2026-12-14T11:00:00Z",
        },
        now,
      ),
    ).toMatchObject({ locked: false, suspicious: false });
  });
  it("calls only a running lock with WORM days WORM", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    const worm = (locked_until, lock_days) =>
      pointMarks(
        { locked_until, storage_v2: { lock_mode: "governance", lock_days } },
        now,
      ).worm;
    expect(worm("2026-12-20T00:00:00Z", 30)).toBe(true);
    expect(worm("2026-12-20T00:00:00Z", 0)).toBe(false);
    expect(worm("2026-12-01T00:00:00Z", 30)).toBe(false);
  });
  it("a 409 with a reason reads as a sentence, other errors do not", () => {
    const refused = (reason, detail = "server text") => ({
      response: { status: 409, data: { detail, reason } },
    });
    expect(refusalText(refused("PROTECTED"), verified, at)).toBe(
      "This point is protected. Turn off Protected first, then delete it.",
    );
    expect(refusalText(refused("PENDING"), verified, at)).toBe(
      "This point is already waiting for its deletion.",
    );
    expect(
      refusalText(
        refused("LOCKED"),
        { ...verified, locked_until: "2026-12-20" },
        at,
      ),
    ).toBe(
      "This point is locked until at 2026-12-20 and cannot be deleted before.",
    );
    // a row loaded before the lock: the server names the time
    expect(
      refusalText(refused("LOCKED", "Locked until X UTC."), verified, at),
    ).toBe("Locked until X UTC.");
    expect(refusalText(refused("NEW_CODE", "Newer text."), null, at)).toBe(
      "Newer text.",
    );
    expect(
      refusalText(
        { response: { status: 409, data: { detail: "x" } } },
        null,
        at,
      ),
    ).toBeNull();
    expect(
      refusalText(
        {
          response: {
            status: 400,
            data: { reason: ["Enter at most 255 characters."] },
          },
        },
        null,
        at,
      ),
    ).toBeNull();
    expect(refusalText(new Error("offline"), null, at)).toBeNull();
    // the reason alone, as refusalText reads it
    expect(pointRefusal("PROTECTED", verified, at)).toMatch(
      "Turn off Protected",
    );
    expect(pointRefusal("LOCKED", { locked_until: "d" }, at)).toBe(
      "This point is locked until at d and cannot be deleted before.",
    );
  });
  it("keeps the server's step-up text, nothing for other errors", () => {
    const text =
      "Confirm with a two-factor code first. Lower retention removes backup points sooner.";
    expect(
      stepUpText({
        response: { status: 403, data: { detail: text, stepup: true } },
      }),
    ).toBe(text);
    expect(
      stepUpText({ response: { status: 403, data: { detail: "No." } } }),
    ).toBe("");
    expect(
      stepUpText({
        response: { status: 409, data: { detail: "x", stepup: true } },
      }),
    ).toBe("");
    expect(
      stepUpText({ response: { status: 403, data: { stepup: true } } }),
    ).toBe("");
    expect(stepUpText(new Error("offline"))).toBe("");
  });
  it("names every rule of the retention preview", () => {
    expect(
      [
        "newest",
        "protected",
        "restore",
        "locked",
        "pending_delete",
        "suspicious",
        "keep_last",
        "all",
      ].map(keptByLabel),
    ).toEqual([
      "Newest point",
      "Protected",
      "Restore running",
      "Hold lock",
      "Deletion pending",
      "Abnormal change not acknowledged",
      "Keep last",
      "No rule set, all kept",
    ]);
    expect(keptByLabel("hourly 2026-12-14 03")).toBe("Hourly 2026-12-14 03");
    expect(keptByLabel("daily 2026-12-14")).toBe("Daily 2026-12-14");
    expect(keptByLabel("weekly 2026-W50")).toBe("Weekly 2026-W50");
    expect(keptByLabel("yearly 2026")).toBe("Yearly 2026");
    expect(keptByLabel("new_rule")).toBe("new_rule");
  });
  it("a new policy sets the hold lock, a stored one keeps its own", () => {
    expect(policyDraft(null).config).toEqual({ hold_days: 7 });
    expect(
      policyDraft(null, { agentId: "c", config: { hold_days: 0 } }).config,
    ).toEqual({ hold_days: 0 });
    expect(policyDraft({ name: "P", config: {}, agents: [] }).config).toEqual(
      {},
    );
    expect(DEFAULTS.hold_days).toBe(7);
    expect(NUMBERS.hold_days).toEqual([0, 3650, "days"]);
    expect(HINTS.hold_days).toBeTruthy();
    expect(fieldLabel("hold_days")).toBe("Hold lock");
    expect(
      GROUPS.find((group) => group.label === "Retention and quota").keys,
    ).toContain("hold_days");
  });
  it("names the abnormal change alert", () => {
    expect(ALERT_KINDS.suspicious).toBe("Abnormal change");
  });
});

describe("run figures", () => {
  it("averages read and sent bytes over the run time", () => {
    const run = {
      started_at: "2026-12-14T12:00:00Z",
      ended_at: "2026-12-14T12:01:40Z",
      counters: { bytes_read: 1000, bytes_sent: 250 },
    };
    expect(runThroughput(run)).toEqual({ read: 10, sent: 2.5 });
    const now = Date.parse("2026-12-14T12:00:10Z");
    expect(runThroughput({ ...run, ended_at: null }, now)).toEqual({
      read: 100,
      sent: 25,
    });
    expect(runThroughput({ ...run, started_at: null }, now)).toBeNull();
    expect(runThroughput({ ...run, ended_at: run.started_at })).toBeNull();
    expect(
      runThroughput({ started_at: run.started_at, counters: {} }, now),
    ).toEqual({ read: 0, sent: 0 });
  });
  it("the dedup ratio needs blocks read and sent", () => {
    expect(dedupRatio({ blocks_read: 42, blocks_new: 10 })).toBe("4.2:1");
    expect(dedupRatio({ blocks_read: 5, blocks_new: 0 })).toBeNull();
    expect(dedupRatio({})).toBeNull();
    expect(dedupRatio()).toBeNull();
  });
  it("lists only the stage times the agent sent, in pipeline order", () => {
    expect(stageTimes({ bytes_read: 1, rate: 2 })).toEqual([]);
    expect(stageTimes()).toEqual([]);
    expect(
      stageTimes({ ms_upload: 30, ms_read: 0, ms_throttle: 5, streams: 4 }).map(
        (stage) => [stage.key, stage.ms],
      ),
    ).toEqual([
      ["ms_read", 0],
      ["ms_upload", 30],
      ["ms_throttle", 5],
    ]);
  });
  it("shows all eight stages once, including measured zero and no guessed times", () => {
    const times = {
      snapshot_ms: 0,
      read_ms: 3,
      hash_dedup_ms: 2,
      compress_ms: 1,
      encrypt_ms: 0,
      net_transfer_ms: 9,
      ingest_write_ms: 1,
      fsync_ms: 7,
    };
    expect(
      stageTimes({ ...times, ms_read: 3, ms_upload: 9, ms_pack: 2 }).map(
        ({ key, ms }) => [key, ms],
      ),
    ).toEqual(Object.entries(times));
    expect(
      stageTimes({ read_ms: null, ms_pack: 20, fsync_ms: 0 }).map(
        ({ key }) => key,
      ),
    ).toEqual(["ms_pack", "fsync_ms"]);
  });
  it("warns for shared storage from half of measured PUT time", () => {
    const timing = { net_transfer_ms: 100, ingest_write_ms: 10, fsync_ms: 40 };
    for (const storage_fs of ["9p", "nfs", "nfs4", "cifs", "virtiofs"]) {
      expect(storageDiagnosis({ ...timing, storage_fs })).toEqual({
        percent: "50.0",
        warn: true,
      });
      expect(
        storageDiagnosis({ ...timing, storage_fs, fsync_ms: 39 }).warn,
      ).toBe(false);
    }
    for (const storage_fs of [null, "ext4", "xfs", "zfs"]) {
      expect(storageDiagnosis({ ...timing, storage_fs }).warn).toBe(false);
    }
    expect(storageDiagnosis({ ...timing, net_transfer_ms: 0 })).toBeNull();
    expect(storageDiagnosis({ ...timing, fsync_ms: null })).toBeNull();
    expect(
      storageDiagnosis({
        storage_fs: "9p",
        ms_upload: 100,
        ingest_write_ms: 1,
        fsync_ms: 64,
      }).warn,
    ).toBe(true);
    expect(storageDiagnosis()).toBeNull();
  });
  it("milliseconds read in the unit that fits", () => {
    expect(msText(0)).toBe("0 ms");
    expect(msText(850)).toBe("850 ms");
    expect(msText(12_400)).toBe("12.4 s");
    expect(msText(3_720_000)).toBe("1h 2m");
  });
  it("the scrub coverage is a share of the kept blocks", () => {
    expect(scrubCoverage({ blocks_total: 0, checked_30d: 0 })).toBeNull();
    expect(scrubCoverage({ blocks_total: 200, checked_30d: 50 })).toBe(0.25);
    expect(scrubCoverage({ blocks_total: 2, checked_30d: 3 })).toBe(1);
  });
});

describe("storage v2", () => {
  it("preserves native defaults and bounds the encrypted staging window", () => {
    const o = storageOptions();
    expect(o.capture.cache_mib).toBe(512);
    expect(protectionBody(o)).not.toHaveProperty("capture");
    o.capture.cache_mib = 7;
    expect(() => protectionBody(o)).toThrow(/cache/);
    o.capture.cache_mib = 16;
    expect(protectionBody(o).capture.cache_mib).toBe(16);
  });
  it("does not apply file exclusions to a disk or use raw ciphertext for files", () => {
    const o = storageOptions({
      capture: {
        mode: "files",
        include: ["docs/**"],
        exclude: ["*.tmp"],
        encryption: "raw_encrypted",
      },
    });
    expect(() => protectionBody(o)).toThrow(/path/);
    o.capture.source = "/srv";
    expect(protectionBody(o).capture).toMatchObject({
      encryption: "logical",
      include: ["docs/**"],
    });
    o.capture.mode = "disk";
    expect(protectionBody(o).capture.exclude).toEqual([]);
  });
  it("defaults to site escrow, requires global consent and never echoes credentials", () => {
    const opts = storageOptions({ passphrase: "hidden", accept_global: true });
    expect(opts).toMatchObject({
      mode: "escrow",
      dedup_scope: "site",
      sync_mode: "checkpoint_batch",
    });
    expect(opts).not.toHaveProperty("passphrase");
    expect(opts).not.toHaveProperty("accept_global");
    opts.dedup_scope = "global";
    expect(() => protectionBody(opts, null, false, false)).toThrow(
      /cross-tenant/,
    );
    const saved = protectionBody(opts, null, false, true, "unused credential");
    expect(saved.accept_global).toBe(true);
    expect(saved).not.toHaveProperty("passphrase");
  });
  it("requires a fresh secret on rotation and a real compliance period", () => {
    const opts = storageOptions({ mode: "zk" });
    expect(() => protectionBody(opts, "zk", true, false)).toThrow(/16/);
    expect(
      protectionBody(opts, "zk", false, false, "never send"),
    ).not.toHaveProperty("passphrase");
    expect(
      protectionBody(opts, null, false, false, "long enough passphrase")
        .passphrase,
    ).toBe("long enough passphrase");
    opts.lock_mode = "compliance";
    expect(() => protectionBody(opts, "zk", false, false)).toThrow(/retention/);
  });
  it("isolates job edits from the policy", () => {
    const policy = { throttle: { rules: [{ days: [1], kbps: 128 }] } };
    const limits = backupLimits(policy);
    limits.throttle.rules[0].days.push(2);
    expect(policy.throttle.rules[0].days).toEqual([1]);
    expect(limits.upload_mib).toBe(0);
  });
});
