// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// states of pending actions; "sent" and the last three only occur on queued
// commands and scripts

const FINISHED: Record<string, { label: string; tone: string }> = {
  completed: { label: "Completed", tone: "positive" },
  failed: { label: "Not run", tone: "negative" },
  expired: { label: "Expired", tone: "neutral" },
  unknown: { label: "Unknown", tone: "warning" },
};

interface Action {
  status: string;
  action_type?: string;
  expires_at?: string | null;
}

export const isDone = (a: Action) =>
  a.status !== "pending" && a.status !== "sent";

export const finishedState = (status: string) =>
  FINISHED[status] ?? { label: status, tone: "neutral" };

export const isQueuedRun = (a: Action) =>
  !!a.expires_at && ["runcmd", "runscript"].includes(a.action_type ?? "");

// history rows of a queued run that ended without a result, or not yet
const HISTORY_RESULTS: Record<string, { label: string; icon: string }> = {
  sent: { label: "Waiting for the result", icon: "hourglass_empty" },
  failed: { label: "Not run", icon: "do_not_disturb_on" },
  unknown: {
    label: "Unknown, the device sent no result",
    icon: "help_outline",
  },
};

export function queuedOutcome(status: string | null | undefined) {
  const known = HISTORY_RESULTS[status ?? ""];
  return known ? { ...known, color: null } : null;
}

export const EXPIRY_OPTIONS = [
  { label: "1 hour", value: 60 },
  { label: "1 day", value: 1440 },
  { label: "7 days", value: 10080 },
  { label: "30 days", value: 43200 },
];
export const DEFAULT_EXPIRY = 10080;

// limit of the server for a queued run, in seconds
const MAX_QUEUED_TIMEOUT = 3600;
export const queuedTimeoutRule = (queued: boolean) => (seconds: number) =>
  !queued ||
  seconds <= MAX_QUEUED_TIMEOUT ||
  `Maximum is ${MAX_QUEUED_TIMEOUT} seconds for a queued run`;

export const startsQueued = (agent: { status?: string }) =>
  !!agent.status && agent.status !== "online";

export const QUEUE_TIP =
  "The device is offline. You can queue this, it then runs once the device is back.";
