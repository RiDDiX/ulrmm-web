// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import { NO_VALUE } from "@/utils/format";
import {
  count,
  defaultParts,
  deviceState,
  FILE_SOURCE_TEXT,
  IMPORT_FILE_MAX,
  importFileError,
  importSummary,
  keptAgentText,
  managedText,
  partNames,
  partNotes,
  partsOffered,
  readOutcome,
  recoveryText,
  removalView,
  removalAskable,
  removalWaiting,
  REPORT_COLUMNS,
  runOpen,
  runProblem,
  runProgress,
  runReport,
  runState,
  saveErrors,
  sendOpen,
  skippedByPart,
  untickedNeeds,
  withoutSiteText,
} from "@/utils/importers";

const OLD_SIX = [
  "clients",
  "custom_fields",
  "scripts",
  "snippets",
  "keystore",
  "devices",
];

describe("partsOffered", () => {
  it("shows only what the source offers, sites with clients", () => {
    expect(partsOffered(OLD_SIX).map((p) => p.key)).toEqual([
      "clients",
      "sites",
      "custom_fields",
      "scripts",
      "snippets",
      "keystore",
      "devices",
    ]);
    expect(partsOffered(["users", "roles"]).map((p) => p.key)).toEqual([
      "roles",
      "users",
    ]);
  });
});

describe("partNotes", () => {
  it("adds a line only above zero", () => {
    expect(partNotes("roles", { unknown_permissions: 0 })).toEqual([]);
    expect(partNotes("roles", { unknown_permissions: 3 })[0]).toMatch(/^3 /);
    expect(partNotes("devices", { with_device_data: 2 })[0]).toMatch(/^2 /);
    expect(partNotes("users", { note: "as it is" })).toEqual(["as it is"]);
    expect(
      partNotes("users", {
        disabled: ["ann"],
        disabled_count: 1,
        sso: ["bob"],
        sso_count: 2,
      }),
    ).toEqual([
      "Disabled over there, activate only on purpose: ann",
      expect.stringMatching(/^Single sign-on over there: bob, \.\.\.\. /),
    ]);
  });

  it("names the policies a run completes", () => {
    expect(partNotes("policies", { to_complete_count: 0 })).toEqual([]);
    expect(
      partNotes("policies", { to_complete: ["A", "B"], to_complete_count: 3 }),
    ).toEqual([
      "3 policies imported earlier are completed with the checks, tasks or alert template they still lack: A, B, ...",
    ]);
    expect(
      partNotes("policies", { to_complete: ["A"], to_complete_count: 1 })[0],
    ).toMatch(/^1 policy imported earlier is completed .* it still lacks: A$/);
  });
});

describe("what is switched on over there", () => {
  it("is named with the place to switch it on", () => {
    expect(partNotes("policies", { review_count: 0 })).toEqual([]);
    expect(
      partNotes("policies", { review: ["A", "B"], review_count: 3 }),
    ).toEqual([
      "3 policies switched on over there but not here, to review and switch on in the Automation Manager: A, B, ...",
    ]);
    expect(
      partNotes("alert_templates", { review: ["T"], review_count: 1 })[0],
    ).toMatch(/^1 alert template switched on .* Alerts Manager: T$/);
  });
});

describe("values of clients already here", () => {
  it("are announced and tick Clients", () => {
    const clients = { new_count: 0, to_complete: ["A"], to_complete_count: 2 };
    expect(partNotes("clients", clients)).toEqual([
      "Custom field values still empty here are filled in for: A, ...",
    ]);
    expect(defaultParts(["clients"], { clients })).toEqual(["clients"]);
  });
});

describe("defaultParts", () => {
  it("ticks what adds something, clients also for new sites alone", () => {
    const plan = {
      clients: { new_count: 0 },
      sites: { new_count: 2 },
      scripts: { new_count: 0 },
      policies: { new_count: 0, to_complete_count: 1 },
      devices: { new_count: 4 },
    };
    expect(
      defaultParts(["clients", "scripts", "policies", "devices"], plan),
    ).toEqual(["clients", "policies", "devices"]);
    expect(
      defaultParts(["clients"], { ...plan, sites: { new_count: 0 } }),
    ).toEqual([]);
  });
});

describe("untickedNeeds", () => {
  const offered = ["clients", "scripts", "policies", "roles", "users"];
  const plan = {
    clients: { new_count: 1 },
    scripts: { new_count: 0 },
    policies: { new_count: 1 },
    roles: { new_count: 1 },
    users: { new_count: 1 },
  };

  it("names a new part another ticked one refers to", () => {
    const lines = untickedNeeds(offered, plan, ["policies", "users"]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Policies .*: refer to Clients, not ticked\./);
    expect(lines[1]).toMatch(/^Users: refer to Roles, not ticked\./);
  });

  it("is quiet when all is ticked or there is nothing new", () => {
    expect(
      untickedNeeds(offered, plan, ["clients", "policies", "roles", "users"]),
    ).toEqual([]);
    expect(
      untickedNeeds(offered, { ...plan, clients: { new_count: 0 } }, [
        "policies",
      ]),
    ).toEqual([]);
  });
});

describe("deviceState", () => {
  it("tells an entry of the import from a managed device", () => {
    expect(deviceState({ agent_id: "x", agent_status: "online" })).toEqual({
      label: "managed here, online",
      color: "positive",
    });
    expect(deviceState({ agent_id: "x", agent_status: "overdue" })).toEqual({
      label: "managed here, overdue",
      color: "warning",
    });
    expect(deviceState({}).label).toBe("imported, not managed yet");
    expect(deviceState({ migrate_state: "sent" }).label).toMatch(/not managed/);
    expect(deviceState({ migrate_state: "failed" }).label).toMatch(
      /not managed/,
    );
    // linked once, its agent was deleted here since
    expect(deviceState({ migrate_state: "linked" }).label).toBe(
      "agent deleted here, not managed",
    );
    expect(managedText([{ agent_id: "x" }, {}])).toMatch(
      /^1 of 2 devices managed here\. The others /,
    );
    expect(managedText([{ agent_id: "x" }])).toBe(
      "1 of 1 device managed here.",
    );
  });
});

describe("importSummary", () => {
  it("names the chosen parts and the links", () => {
    const r = { clients: 2, sites: 3, users: 1, devices: 4, linked: 1 };
    expect(importSummary(r, ["clients", "users", "devices"])).toBe(
      "Added 2 clients, 3 sites, 1 user, 4 devices; 1 device linked to enrolled agents.",
    );
    expect(importSummary({ roles: 0 }, ["roles"])).toBe("Added 0 roles.");
    expect(
      importSummary({ url_actions: 1, policies: 1, keystore: 1 }, [
        "url_actions",
        "policies",
        "keystore",
      ]),
    ).toBe("Added 1 key store entry, 1 URL action, 1 policy.");
    expect(
      importSummary({ policies: 0, completed: { policies: 2 } }, ["policies"]),
    ).toBe("Added 0 policies; 2 policies completed.");
    expect(
      importSummary({ policies: 1, completed: { policies: 0 } }, ["policies"]),
    ).toBe("Added 1 policy.");
  });
});

describe("count", () => {
  it("uses the singular only for one", () => {
    expect(count(1, "device")).toBe("1 device");
    expect(count(0, "device")).toBe("0 devices");
    expect(count(2, "policy", "policies")).toBe("2 policies");
    expect(withoutSiteText(1)).toMatch(/^1 device has no site/);
    expect(withoutSiteText(3)).toMatch(/^3 devices have no site/);
    expect(partNotes("roles", { unknown_permissions: 1 })[0]).toMatch(
      /^1 permission .* is left out/,
    );
    expect(partNotes("devices", { with_device_data: 1 })[0]).toMatch(
      /^1 device brings its own/,
    );
  });
});

describe("skippedByPart", () => {
  it("keeps the import order and drops empty parts", () => {
    const item = { name: "a", reason: "b" };
    expect(
      skippedByPart({ devices: [item], policies: [item], roles: [] }),
    ).toEqual([
      {
        label: "Policies with their checks and tasks",
        items: [item],
        total: 1,
      },
      { label: "Devices", items: [item], total: 1 },
    ]);
    expect(skippedByPart(undefined)).toEqual([]);
  });

  it("counts what the server left out of the list", () => {
    const item = { name: "a", reason: "b" };
    expect(
      skippedByPart({ devices: [item], roles: [item] }, { devices: 350 }),
    ).toEqual([
      { label: "Roles", items: [item], total: 1 },
      { label: "Devices", items: [item], total: 350 },
    ]);
  });
});

describe("an import in the background", () => {
  const parts = ["clients", "scripts", "devices", "policies"];
  const run = { parts, state: "running" };

  it("is followed until it ended", () => {
    const states = ["queued", "running", "done", "failed", "cut_off"];
    expect(states.filter((state) => runOpen({ state }))).toEqual([
      "queued",
      "running",
    ]);
    expect(runOpen(null)).toBe(false);
    expect(states.map((s) => runState(s).label)).toEqual([
      "queued",
      "running",
      "finished",
      "failed",
      "cut off",
    ]);
  });

  it("shows the part in plain words and how far the whole is", () => {
    expect(runProgress({ ...run, state: "queued" })).toEqual({
      label: "Waiting to start",
      counted: "",
      value: null,
    });
    expect(runProgress(run).label).toBe("Starting");
    const at = (
      part: string,
      done: number,
      total: number,
      finished: string[],
    ) => runProgress({ ...run, progress: { part, done, total, finished } });
    expect(at("scripts", 5, 10, ["clients"])).toEqual({
      label: "Part 2 of 4: scripts",
      counted: "5 of 10",
      value: 0.375,
    });
    expect(at("scripts", 0, 0, ["clients"])).toEqual({
      label: "Part 2 of 4: scripts",
      counted: "",
      value: 0.25,
    });
    // the counter got lost, what is committed did not
    expect(at("", 0, 0, ["clients"]).label).toBe("Part 2 of 4");
    // the step after the last part never runs over the end
    expect(at("linking", 0, 0, parts)).toEqual({
      label: "Linking enrolled agents",
      counted: "",
      value: 1,
    });
  });

  it("says why it ended early and what is in", () => {
    expect(runProblem({ parts, state: "done" })).toBe("");
    expect(runProblem({ parts, state: "failed", error: "Busy." })).toBe(
      "Busy. Nothing was imported.",
    );
    const progress = { part: "", done: 0, total: 0, finished: ["clients"] };
    expect(runProblem({ parts, state: "cut_off", progress })).toBe(
      "The import did not finish. Imported before that: clients, sites. A new import adds the rest.",
    );
    expect(partNames(["keystore", "scripts"])).toBe(
      "scripts, key store entries",
    );
  });

  const many = Array.from({ length: 250 }, (_, i) => ({
    name: `d${i}`,
    reason: "no site",
  }));
  const result = {
    clients: 2,
    sites: 3,
    scripts: 1,
    skipped: { devices: many },
    skipped_total: { devices: 250 },
    filled: { policies: [{ name: "Acme", reason: "set" }] },
    filled_total: { policies: 1 },
  };

  it("reports the first rows on the page and all of them in the file", () => {
    const report = runReport({ parts, state: "done", result });
    expect(report.problem).toBe("");
    expect(report.text).toMatch(/^Added 2 clients, 3 sites, 1 script, /);
    expect(report.lists.map((l) => [l.title, l.items.length, l.total])).toEqual(
      [
        ["Devices: 250 left out", 200, 250],
        ["Policies with their checks and tasks: 1 assigned", 1, 1],
      ],
    );
    expect(report.rows).toHaveLength(5 + 250 + 1);
    expect(report.rows[0]).toEqual({
      part: "Clients",
      result: "added",
      details: 2,
    });
    expect(report.rows.at(-2)).toEqual({
      part: "Devices",
      result: "left out",
      name: "d249",
      details: "no site",
    });
    expect(report.rows.at(-1)).toMatchObject({ result: "assigned" });
    const names = REPORT_COLUMNS.map((c) => c.name);
    for (const row of report.rows)
      expect(Object.keys(row).every((k) => names.includes(k))).toBe(true);
  });

  it("counts only the finished parts of one that ended early", () => {
    const progress = { part: "", done: 0, total: 0, finished: ["clients"] };
    const report = runReport({ parts, state: "failed", progress, result });
    expect(report.text).toBe("Added 2 clients, 3 sites.");
    expect(
      report.rows.filter((r) => r.result === "added").map((r) => r.part),
    ).toEqual(["Clients", "Sites (with their clients)"]);
    expect(runReport({ parts, state: "done", result: null })).toMatchObject({
      problem: "There is no report of this import.",
      rows: [],
    });
  });
});

describe("importFileError", () => {
  it("lets a file up to 64 MB through and stops a larger one", () => {
    expect(importFileError({ size: IMPORT_FILE_MAX })).toBe("");
    expect(importFileError({ size: IMPORT_FILE_MAX + 1 })).toBe(
      "The file is larger than 64 MB.",
    );
    expect(importFileError(null)).toBe("Choose the export file.");
    expect(IMPORT_FILE_MAX).toBe(64 * 1024 * 1024);
  });
});

describe("readOutcome", () => {
  it("waits until last_fetch moves or an error is set", () => {
    expect(readOutcome("t1", null)).toBe("running");
    expect(readOutcome("t1", { last_fetch: "t1", last_error: "" })).toBe(
      "running",
    );
    expect(readOutcome("t1", { last_fetch: "t2", last_error: "" })).toBe(
      "done",
    );
    expect(readOutcome(null, { last_fetch: "t2" })).toBe("done");
  });

  it("sees the same error as last time", () => {
    expect(readOutcome("t1", { last_fetch: "t1", last_error: "500" })).toBe(
      "failed",
    );
  });
});

describe("FILE_SOURCE_TEXT", () => {
  it("removes the old agent before the ulrmm agent is installed", () => {
    const remove = FILE_SOURCE_TEXT.indexOf("remove the old agent");
    expect(remove).toBeGreaterThan(-1);
    expect(FILE_SOURCE_TEXT.indexOf("install the ulrmm agent")).toBeGreaterThan(
      remove,
    );
    expect(FILE_SOURCE_TEXT).toContain("Agent recovery");
  });
});

describe("sendOpen", () => {
  it("waits only for devices of the send without a state", () => {
    const ids = new Set([1, 2]);
    const rows = [
      { id: 1, migrate_state: "sent" },
      { id: 2, agent_id: "a", migrate_state: "" },
      { id: 3, migrate_state: "" },
    ];
    expect(sendOpen(rows, ids)).toBe(false);
    expect(sendOpen([{ id: 1, migrate_state: "" }], ids)).toBe(true);
    expect(sendOpen([{ id: 1, migrate_state: "failed" }], ids)).toBe(false);
  });
});

describe("saveErrors", () => {
  const fields = ["name", "url", "secrets"];

  it("keeps known fields inline", () => {
    expect(saveErrors({ name: ["taken"], url: "bad" }, fields)).toEqual({
      fields: { name: "taken", url: "bad" },
      message: "",
    });
  });

  it("puts other keys into the message", () => {
    expect(
      saveErrors(
        {
          name: ["taken"],
          verify_tls: ["must be a boolean"],
          options: { client_id: ["required"] },
          non_field_errors: ["unknown kind"],
        },
        fields,
      ),
    ).toEqual({
      fields: { name: "taken" },
      message: "Verify tls: must be a boolean Options: required unknown kind",
    });
  });

  it("shows a detail and a text body", () => {
    expect(saveErrors({ detail: "no permission" }, fields)).toEqual({
      fields: {},
      message: "no permission",
    });
    expect(saveErrors("Bad request", fields).message).toBe("Bad request");
    const busy =
      "A read, an import or a send runs for this source; try again when it is done.";
    expect(saveErrors(busy, fields)).toEqual({ fields: {}, message: busy });
    expect(saveErrors("<html>500</html>", fields).message).toBe("");
    expect(saveErrors(undefined, fields)).toEqual({ fields: {}, message: "" });
  });
});

describe("removalView", () => {
  const fmt = (v: string) => `at ${v}`;

  it.each([
    ["", "", NO_VALUE],
    ["waiting_here", "offline here", "waiting for the device here"],
    [
      "waiting_there",
      "offline on the other server",
      "waiting for it on the other server",
    ],
    ["not_removed", "not removed within 7 days", "not removed"],
  ])("%s", (state, reason, label) => {
    const v = removalView({ remove_state: state, remove_reason: reason }, fmt);
    expect(v.label).toBe(label);
    expect(v.details).toEqual(reason ? [reason] : []);
  });

  it("shows the time and the repair of a removal", () => {
    const v = removalView(
      { remove_state: "removed", remove_at: "t", recovery: "failed: timeout" },
      fmt,
    );
    expect(v).toEqual({
      label: "removed",
      color: "positive",
      details: [
        "at t",
        "Repair of remote control failed and is tried again hourly: timeout",
      ],
    });
  });

  it("knows which rows still wait", () => {
    expect(removalWaiting({ remove_state: "waiting_there" })).toBe(true);
    expect(removalWaiting({ remove_state: "sending" })).toBe(false);
  });

  it("names an earlier removal in the send dialog", () => {
    expect(keptAgentText([{ remove_state: "" }])).toBe(
      "The old agent stays installed; remove it once the device shows up here.",
    );
    expect(
      keptAgentText([
        { remove_state: "waiting_here" },
        { remove_state: "" },
        { remove_state: "waiting_there" },
      ]),
    ).toBe(
      "The removal of the old agent asked for earlier still waits for 2 devices and is sent once they are online here; use Withdraw removal to keep the old agent.",
    );
  });

  it("asks again only where nothing waits, is sent or done", () => {
    const states = ["", "not_removed", "waiting_here", "sending", "removed"];
    expect(states.filter((s) => removalAskable({ remove_state: s }))).toEqual([
      "",
      "not_removed",
    ]);
  });
});

describe("recoveryText", () => {
  it.each([
    ["", ""],
    [
      "pending",
      "Repair of remote control is scheduled for 5 minutes after the removal.",
    ],
    ["ok", "Remote control repaired."],
    [
      "failed: no answer",
      "Repair of remote control failed and is tried again hourly: no answer",
    ],
    [
      "given up: never answered",
      "Remote control not repaired (never answered); reinstall it by hand.",
    ],
    [
      "no agent is linked here",
      "Remote control not repaired (no agent is linked here); reinstall it by hand.",
    ],
  ])("%s", (value, text) => {
    expect(recoveryText(value)).toBe(text);
  });
});
