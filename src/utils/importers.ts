// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// Wording for the Import page: the parts of an import, how far it is, what
// came of it, and where the removal of a device's old agent stands.
import { NO_VALUE } from "@/utils/format";
import { humanizeFieldKey } from "@/utils/notify";

// "1 device", "2 devices"; many for nouns that do not just take an s
export function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export interface Skipped {
  name: string;
  reason: string;
}

// in the server's import order; part "" is shown but imported with clients
export const IMPORT_PARTS = [
  {
    key: "clients",
    part: "clients",
    label: "Clients",
    one: "client",
    noun: "clients",
  },
  {
    key: "sites",
    part: "",
    label: "Sites (with their clients)",
    one: "site",
    noun: "sites",
  },
  {
    key: "custom_fields",
    part: "custom_fields",
    label: "Custom fields",
    one: "custom field",
    noun: "custom fields",
  },
  {
    key: "scripts",
    part: "scripts",
    label: "Scripts",
    one: "script",
    noun: "scripts",
  },
  {
    key: "snippets",
    part: "snippets",
    label: "Script snippets",
    one: "snippet",
    noun: "snippets",
  },
  {
    key: "keystore",
    part: "keystore",
    label: "Key store",
    one: "key store entry",
    noun: "key store entries",
  },
  {
    key: "url_actions",
    part: "url_actions",
    label: "URL actions",
    one: "URL action",
    noun: "URL actions",
  },
  {
    key: "alert_templates",
    part: "alert_templates",
    label: "Alert templates",
    one: "alert template",
    noun: "alert templates",
  },
  {
    key: "policies",
    part: "policies",
    label: "Policies with their checks and tasks",
    one: "policy",
    noun: "policies",
  },
  { key: "roles", part: "roles", label: "Roles", one: "role", noun: "roles" },
  { key: "users", part: "users", label: "Users", one: "user", noun: "users" },
  {
    key: "reports",
    part: "reports",
    label: "Reports, HTML templates and data queries",
    one: "report entry",
    noun: "report entries",
  },
  {
    key: "devices",
    part: "devices",
    label: "Devices",
    one: "device",
    noun: "devices",
  },
];

export type ImportPart = (typeof IMPORT_PARTS)[number];

// the parts a source offers; sites come along with clients
export function partsOffered(offered: string[]): ImportPart[] {
  return IMPORT_PARTS.filter((p) => offered.includes(p.part || "clients"));
}

type PlanPart = {
  new_count?: number;
  to_complete_count?: number;
};

// ticked at first: what adds something; sites come along with clients
export function defaultParts(
  offered: string[],
  plan: Record<string, PlanPart | undefined>,
): string[] {
  const adds = (key: string) =>
    !!(plan[key]?.new_count || plan[key]?.to_complete_count);
  return partsOffered(offered)
    .filter(
      (p) => p.part && (adds(p.key) || (p.part === "clients" && adds("sites"))),
    )
    .map((p) => p.part);
}

// what a part refers to; a gap here is not filled by a later import
const NEEDS: Record<string, string[]> = {
  alert_templates: ["clients", "scripts", "url_actions"],
  policies: ["clients", "custom_fields", "scripts", "alert_templates"],
  roles: ["clients"],
  users: ["roles"],
  devices: ["clients", "custom_fields", "scripts", "policies"],
};

// ticked parts that refer to a part with new entries that is not ticked
export function untickedNeeds(
  offered: string[],
  plan: Record<string, PlanPart | undefined>,
  ticked: string[],
): string[] {
  const label = (part: string) =>
    IMPORT_PARTS.find((p) => p.part === part)!.label;
  const open = defaultParts(offered, plan).filter((p) => !ticked.includes(p));
  return ticked
    .map((part) => ({
      part,
      needs: (NEEDS[part] || []).filter((n) => open.includes(n)),
    }))
    .filter((t) => t.needs.length)
    .map(
      (t) =>
        `${label(t.part)}: refer to ${t.needs.map(label).join(", ")}, not ticked. What is missing then is left out, and a later import does not add all of it.`,
    );
}

// short lines under a part of the plan, only when there is something to say
export function partNotes(
  key: string,
  part: {
    note?: string;
    unknown_permissions?: number;
    with_device_data?: number;
    to_complete?: string[];
    to_complete_count?: number;
    review?: string[];
    review_count?: number;
    disabled?: string[];
    disabled_count?: number;
    sso?: string[];
    sso_count?: number;
  },
): string[] {
  const notes: string[] = [];
  const listed = (names: string[] | undefined, total: number) =>
    `${(names || []).join(", ")}${total > (names || []).length ? ", ..." : ""}`;
  const perms = part.unknown_permissions || 0;
  const own = part.with_device_data || 0;
  const fill = part.to_complete_count || 0;
  if (key === "roles" && perms)
    notes.push(
      `${count(perms, "permission")} this installation does not have ${perms === 1 ? "is" : "are"} left out.`,
    );
  if (key === "devices" && own)
    notes.push(
      `${count(own, "device")} ${own === 1 ? "brings its" : "bring their"} own policy, settings, checks, tasks or patch policy, for what the agent here has not set. Policy and settings apply when it links, the others after their release, or at once when everything is switched on.`,
    );
  if (key === "clients" && fill)
    notes.push(
      `Custom field values still empty here are filled in for: ${listed(part.to_complete, fill)}`,
    );
  if (key === "policies" && fill) {
    notes.push(
      `${count(fill, "policy", "policies")} imported earlier ${fill === 1 ? "is" : "are"} completed with the checks, tasks or alert template ${fill === 1 ? "it still lacks" : "they still lack"}: ${listed(part.to_complete, fill)}`,
    );
  }
  const off = part.review_count || 0;
  if (off) {
    const [one, many, where] =
      key === "policies"
        ? ["policy", "policies", "Automation Manager"]
        : ["alert template", "alert templates", "Alerts Manager"];
    notes.push(
      `${count(off, one, many)} switched on over there but not here, to review and switch on in the ${where}: ${listed(part.review, off)}`,
    );
  }
  if (part.note) notes.push(part.note);
  if (part.disabled_count)
    notes.push(
      `Disabled over there, activate only on purpose: ${listed(part.disabled, part.disabled_count)}`,
    );
  if (part.sso_count)
    notes.push(
      `Single sign-on over there: ${listed(part.sso, part.sso_count)}. Single sign-on here refuses an address that belongs to a user already, so delete the imported user before the first sign-in, or untick Users.`,
    );
  return notes;
}

// "Added 2 clients, 1 site ...; 1 policy completed; 3 devices linked to
// enrolled agents."
export function importSummary(
  result: Record<string, unknown>,
  parts: string[],
): string {
  const added = IMPORT_PARTS.filter((p) =>
    parts.includes(p.part || "clients"),
  ).map((p) => count(Number(result[p.key]) || 0, p.one, p.noun));
  let text = `Added ${added.join(", ")}`;
  const completed = (result.completed as Record<string, number> | undefined)
    ?.policies;
  if (completed)
    text += `; ${count(completed, "policy", "policies")} completed`;
  if (parts.includes("devices"))
    text += `; ${count(Number(result.linked) || 0, "device")} linked to enrolled agents`;
  return `${text}.`;
}

export function withoutSiteText(n: number): string {
  return `${count(n, "device")} ${n === 1 ? "has" : "have"} no site in the source and cannot be placed.`;
}

export const REPORT_ROWS = 200;

// [{label, items, total}] per part that left something out, in import order;
// the page shows the first rows, the CSV of the report has all
export function skippedByPart(
  skipped?: Record<string, Skipped[]> | null,
  totals?: Record<string, number> | null,
): { label: string; items: Skipped[]; total: number }[] {
  return IMPORT_PARTS.filter((p) => skipped?.[p.key]?.length).map((p) => ({
    label: p.label,
    items: skipped![p.key].slice(0, REPORT_ROWS),
    total: Math.max(totals?.[p.key] || 0, skipped![p.key].length),
  }));
}

export interface ImportRun {
  parts: string[];
  state: string;
  error?: string;
  progress?: {
    part: string;
    done: number;
    total: number;
    finished: string[];
  } | null;
  result?:
    | (Record<string, unknown> & {
        skipped?: Record<string, Skipped[]>;
        skipped_total?: Record<string, number>;
        filled?: Record<string, Skipped[]>;
        filled_total?: Record<string, number>;
      })
    | null;
}

export function runOpen(run?: { state: string } | null): boolean {
  return run?.state === "queued" || run?.state === "running";
}

export function runState(state: string): { label: string; color: string } {
  switch (state) {
    case "done":
      return { label: "finished", color: "positive" };
    case "failed":
      return { label: "failed", color: "negative" };
    case "cut_off":
      return { label: "cut off", color: "warning" };
  }
  return { label: state, color: "info" };
}

// "clients, sites, key store entries"
export function partNames(parts: string[]): string {
  return partsOffered(parts)
    .map((p) => p.noun)
    .join(", ");
}

// value is the whole import from 0 to 1, null while there is nothing to count
export function runProgress(run: ImportRun): {
  label: string;
  counted: string;
  value: number | null;
} {
  const p = run.progress;
  if (!p)
    return {
      label: run.state === "queued" ? "Waiting to start" : "Starting",
      counted: "",
      value: null,
    };
  const all = run.parts.length;
  const name = p.part && IMPORT_PARTS.find((i) => i.part === p.part)?.noun;
  return {
    label:
      // the step after the last part
      p.part === "linking"
        ? "Linking enrolled agents"
        : `Part ${Math.min(p.finished.length + 1, all)} of ${all}${name ? `: ${name}` : ""}`,
    counted: p.total ? `${p.done} of ${p.total}` : "",
    value: Math.min(
      1,
      (p.finished.length + (p.total ? p.done / p.total : 0)) / all,
    ),
  };
}

// what an import that ended early got through
const finishedParts = (run: ImportRun) => run.progress?.finished || [];

export function runProblem(run: ImportRun): string {
  if (run.state !== "failed" && run.state !== "cut_off") return "";
  const why = (run.error || "The import did not finish").replace(/\.$/, "");
  const names = partNames(finishedParts(run));
  return names
    ? `${why}. Imported before that: ${names}. A new import adds the rest.`
    : `${why}. Nothing was imported.`;
}

export const REPORT_COLUMNS = [
  { name: "part", label: "Part" },
  { name: "result", label: "Result" },
  { name: "name", label: "Name" },
  { name: "details", label: "Details" },
];

// what the page shows of an import that ended; rows is all of it for the CSV
export function runReport(run: ImportRun): {
  problem: string;
  text: string;
  lists: { title: string; leftOut: boolean; items: Skipped[]; total: number }[];
  rows: Record<string, unknown>[];
} {
  const problem = runProblem(run);
  const r = run.result;
  if (!r)
    return {
      problem: problem || "There is no report of this import.",
      text: "",
      lists: [],
      rows: [],
    };
  const parts = run.state === "done" ? run.parts : finishedParts(run);
  const rows = (result: string, by?: Record<string, Skipped[]>) =>
    IMPORT_PARTS.flatMap((p) =>
      (by?.[p.key] || []).map((s) => ({
        part: p.label,
        result,
        name: s.name,
        details: s.reason,
      })),
    );
  return {
    problem,
    text: parts.length ? importSummary(r, parts) : "",
    lists: [
      ...skippedByPart(r.skipped, r.skipped_total).map(({ label, ...g }) => ({
        ...g,
        title: `${label}: ${g.total} left out`,
        leftOut: true,
      })),
      // client, site and default slots the run set
      ...skippedByPart(r.filled, r.filled_total).map(({ label, ...g }) => ({
        ...g,
        title: `${label}: ${g.total} assigned`,
        leftOut: false,
      })),
    ],
    rows: [
      ...partsOffered(parts).map((p) => ({
        part: p.label,
        result: "added",
        details: Number(r[p.key]) || 0,
      })),
      ...rows("left out", r.skipped),
      ...rows("assigned", r.filled),
    ],
  };
}

export interface SourceState {
  last_fetch?: string | null;
  last_error?: string;
}

// a read clears last_error when it starts, so any error is this read's
export function readOutcome(
  beforeFetch: string | null | undefined,
  now: SourceState | null,
): "running" | "failed" | "done" {
  if (!now) return "running";
  if (now.last_error) return "failed";
  return now.last_fetch !== beforeFetch ? "done" : "running";
}

export const IMPORT_FILE_MAX = 64 * 1024 * 1024;

// checked before sending, the server refuses larger files anyway
export function importFileError(file?: { size: number } | null): string {
  if (!file) return "Choose the export file.";
  return file.size > IMPORT_FILE_MAX ? "The file is larger than 64 MB." : "";
}

// the order matters: removing the old agent after the ulrmm agent is installed
// takes this installation's remote-control agent with it
export const FILE_SOURCE_TEXT =
  "This source was read from a file, so there is no server to send installers through. " +
  "First remove the old agent from each device by hand: this also removes the remote-control agent, which is this installation's once the ulrmm agent is installed. " +
  "Then install the ulrmm agent with a deployment link (Windows, Linux) or the command of the Install Agent dialog. " +
  "A device links by host name and site when its agent enrolls; use Link enrolled agents for devices that enrolled earlier. " +
  "If the ulrmm agent was installed first, run Agent recovery (Mesh Agent) on the device to repair remote control.";

export interface DeviceRow {
  agent_id?: string | null;
  agent_status?: string | null;
  migrate_state?: string;
}

// an imported device is only a list entry until the ulrmm agent runs on it
export function deviceState(row: DeviceRow): { label: string; color: string } {
  if (row.agent_id)
    return row.agent_status === "online"
      ? { label: "managed here, online", color: "positive" }
      : {
          label: `managed here, ${row.agent_status || "offline"}`,
          color: "warning",
        };
  switch (row.migrate_state) {
    case "sent":
      return { label: "installer sent, not managed yet", color: "info" };
    case "failed":
      return { label: "sending failed, not managed", color: "negative" };
    case "linked":
      return { label: "agent deleted here, not managed", color: "warning" };
  }
  return { label: "imported, not managed yet", color: "grey-6" };
}

export function managedText(rows: DeviceRow[]): string {
  const managed = rows.filter((d) => d.agent_id).length;
  const text = `${managed} of ${count(rows.length, "device")} managed here.`;
  return managed === rows.length
    ? text
    : `${text} The others are only entries of the import: nothing is monitored or run on them until the ulrmm agent is installed there and enrolls.`;
}

export interface SendRow {
  id: number;
  agent_id?: string | null;
  migrate_state?: string;
}

// a device of the send that is neither linked nor has a state from the send yet
export function sendOpen(rows: SendRow[], ids: Set<number>): boolean {
  return rows.some((d) => ids.has(d.id) && !d.agent_id && !d.migrate_state);
}

function firstText(value: unknown): string {
  if (Array.isArray(value)) return firstText(value[0]);
  if (value && typeof value === "object")
    return firstText(Object.values(value)[0]);
  return value == null ? "" : String(value);
}

// a rejected save: errors of the given form fields go inline, the rest into
// one message; "" when the server gave no readable text (an HTML page)
export function saveErrors(
  data: unknown,
  fields: string[],
): { fields: Record<string, string>; message: string } {
  const inline: Record<string, string> = {};
  if (typeof data === "string")
    return {
      fields: inline,
      message: data.trimStart().startsWith("<") ? "" : data.trim(),
    };
  if (Array.isArray(data)) data = { non_field_errors: data };
  const rest: string[] = [];
  if (data && typeof data === "object")
    for (const [k, v] of Object.entries(data)) {
      const text = firstText(v);
      if (!text) continue;
      if (fields.includes(k)) inline[k] = text;
      else if (k === "detail" || k === "non_field_errors") rest.push(text);
      else rest.push(`${humanizeFieldKey(k)}: ${text}`);
    }
  return { fields: inline, message: rest.join(" ") };
}

export interface RemovalRow {
  remove_state?: string;
  remove_at?: string | null;
  remove_reason?: string;
  recovery?: string;
}

export interface RemovalView {
  label: string;
  color: string;
  details: string[];
}

const REMOVAL_STATES: Record<string, [string, string]> = {
  waiting_here: ["waiting for the device here", "grey-6"],
  waiting_there: ["waiting for it on the other server", "info"],
  sending: ["being sent", "warning"],
  removed: ["removed", "positive"],
  not_removed: ["not removed", "negative"],
};

// the repair of remote control after a removal: pending, ok,
// "failed: <reason>" (tried again), "given up: <reason>" or a final reason
export function recoveryText(recovery?: string): string {
  if (!recovery) return "";
  if (recovery === "pending")
    return "Repair of remote control is scheduled for 5 minutes after the removal.";
  if (recovery === "ok") return "Remote control repaired.";
  if (recovery.startsWith("failed:"))
    return `Repair of remote control failed and is tried again hourly: ${recovery.replace(/^failed: */, "")}`;
  return `Remote control not repaired (${recovery.replace(/^given up: */, "")}); reinstall it by hand.`;
}

// where the removal of the old agent stands; fmt formats the time
export function removalView(
  row: RemovalRow,
  fmt: (value: string) => string,
): RemovalView {
  const state = REMOVAL_STATES[row.remove_state || ""];
  if (!state)
    return {
      label: NO_VALUE,
      color: "",
      details: row.remove_reason ? [row.remove_reason] : [],
    };
  const details: string[] = [];
  if (row.remove_state === "removed") {
    if (row.remove_at) details.push(fmt(row.remove_at));
  } else if (row.remove_reason) details.push(row.remove_reason);
  const repair = recoveryText(row.recovery);
  if (repair) details.push(repair);
  return { label: state[0], color: state[1], details };
}

export function removalWaiting(row: RemovalRow): boolean {
  return (
    row.remove_state === "waiting_here" || row.remove_state === "waiting_there"
  );
}

// the send dialog without removal: an earlier request still holds
export function keptAgentText(rows: RemovalRow[]): string {
  const waiting = rows.filter(removalWaiting).length;
  if (!waiting) {
    return "The old agent stays installed; remove it once the device shows up here.";
  }
  return `The removal of the old agent asked for earlier still waits for ${count(waiting, "device")} and is sent once ${waiting === 1 ? "it is" : "they are"} online here; use Withdraw removal to keep the old agent.`;
}

// no removal waiting, being sent or done: one can be asked for
export function removalAskable(row: RemovalRow): boolean {
  return (
    !removalWaiting(row) &&
    row.remove_state !== "sending" &&
    row.remove_state !== "removed"
  );
}
