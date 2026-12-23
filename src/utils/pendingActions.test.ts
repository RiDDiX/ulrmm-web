// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import {
  finishedState,
  isDone,
  isQueuedRun,
  queuedOutcome,
  queuedTimeoutRule,
  startsQueued,
} from "@/utils/pendingActions";
import { historyActivityRow } from "@/utils/appupdates";

describe("pending action states", () => {
  it.each([
    ["pending", false],
    ["sent", false],
    ["completed", true],
    ["failed", true],
    ["expired", true],
    ["unknown", true],
  ])("%s is finished: %s", (status, done) => {
    expect(isDone({ status })).toBe(done);
  });

  it("labels the finished states", () => {
    expect(
      ["completed", "failed", "expired", "unknown"].map(
        (s) => finishedState(s).label,
      ),
    ).toEqual(["Completed", "Not run", "Expired", "Unknown"]);
    expect(finishedState("new").label).toBe("new");
  });

  it("takes only commands and scripts with an expiry for queued runs", () => {
    const expires_at = "2026-12-30T10:00:00Z";
    const action = { status: "pending", expires_at };
    expect(isQueuedRun({ ...action, action_type: "runcmd" })).toBe(true);
    expect(isQueuedRun({ ...action, action_type: "runscript" })).toBe(true);
    expect(isQueuedRun({ ...action, action_type: "schedreboot" })).toBe(false);
    expect(isQueuedRun({ status: "pending", action_type: "runcmd" })).toBe(
      false,
    );
  });
});

describe("queued runs", () => {
  it("preselects the queue only for a device known to be away", () => {
    expect(startsQueued({ status: "offline" })).toBe(true);
    expect(startsQueued({ status: "overdue" })).toBe(true);
    expect(startsQueued({ status: "online" })).toBe(false);
    expect(startsQueued({})).toBe(false);
  });

  it("limits the timeout of queued runs only", () => {
    expect(queuedTimeoutRule(true)(3600)).toBe(true);
    expect(queuedTimeoutRule(true)(3601)).toContain("3600");
    expect(queuedTimeoutRule(false)(7200)).toBe(true);
  });

  it("overrides the history result only without an answer", () => {
    expect(queuedOutcome("unknown")?.label).toBe(
      "Unknown, the device sent no result",
    );
    expect(queuedOutcome("failed")?.label).toBe("Not run");
    expect(queuedOutcome("sent")?.label).toBe("Waiting for the result");
    expect(queuedOutcome("completed")).toBeNull();
    expect(queuedOutcome(null)).toBeNull();
    expect(
      historyActivityRow({
        id: 1,
        time: "t",
        type: "cmd_run",
        command: "id",
        username: "admin",
        queued_status: "sent",
      }).caption,
    ).toBe("Command by admin · waiting for the result");
  });
});
