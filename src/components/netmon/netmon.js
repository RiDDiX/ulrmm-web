// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { normalizeCidr, parseCidr } from "@/components/discovery/ipv4";
import { NO_VALUE, capitalize } from "@/utils/format";

// netmon DeviceKind on the server
export const DEVICE_KINDS = [
  { value: "printer", label: "Printer", icon: "print" },
  { value: "switch", label: "Switch", icon: "device_hub" },
  { value: "router", label: "Router", icon: "router" },
  { value: "firewall", label: "Firewall", icon: "security" },
  { value: "ap", label: "Access point", icon: "wifi" },
  { value: "nas", label: "NAS", icon: "storage" },
  { value: "ups", label: "UPS", icon: "battery_charging_full" },
  { value: "other", label: "Other", icon: "devices_other" },
];

// VLAN rules also name the agent monitoring types
export const VLAN_KINDS = [
  ...DEVICE_KINDS,
  { value: "server", label: "Server", icon: "dns" },
  { value: "workstation", label: "Workstation", icon: "computer" },
];

export const kindMeta = (kind) =>
  VLAN_KINDS.find((k) => k.value === kind) ?? DEVICE_KINDS.at(-1);

// type filter: All plus every type with its count
export function kindOptions(rows) {
  const counts = {};
  for (const row of rows) counts[row.kind] = (counts[row.kind] || 0) + 1;
  return [
    { value: "all", label: `All (${rows.length})` },
    ...DEVICE_KINDS.map(({ value, label }) => ({
      value,
      label: `${label} (${counts[value] || 0})`,
    })),
  ];
}

export const VLAN_STATUS = {
  ok: { label: "Allowed", cls: "rmm-pill--positive" },
  warning: { label: "Wrong VLAN", cls: "rmm-pill--warning" },
  none: { label: "Not checked", cls: "rmm-pill--neutral" },
};

export const vlanText = (vlan) =>
  vlan ? `${vlan.vid} ${vlan.name ?? ""}`.trim() : NO_VALUE;

export const MAX_SUBNETS = 16;

// "10.0.20.0/24, 10.0.30.0/24" -> networks with the host bits cleared, or the
// first problem. The server checks overlaps with the site's other VLANs.
export function parseSubnets(text) {
  const subnets = [];
  for (const part of String(text ?? "").split(/[\s,;]+/)) {
    if (!part) continue;
    const net = part.includes("/") ? parseCidr(part) : null;
    if (!net)
      return { subnets, error: `${part} is not a network like 10.0.20.0/24` };
    if (net.prefix < 8)
      return { subnets, error: `${part}: the prefix has to be /8 to /32` };
    const cidr = normalizeCidr(part);
    if (!subnets.includes(cidr)) subnets.push(cidr);
  }
  if (subnets.length > MAX_SUBNETS)
    return { subnets, error: `At most ${MAX_SUBNETS} subnets` };
  return { subnets, error: "" };
}

export const PRINTER_STATUS = {
  idle: "Idle",
  printing: "Printing",
  warmup: "Warming up",
  other: "Other",
  unknown: "Unknown",
};

// error states that stop printing; the others only warn
const PRINTER_FAULTS = new Set([
  "no paper",
  "no toner",
  "door open",
  "paper jam",
  "offline",
  "service requested",
  "input tray missing",
  "output tray missing",
  "supply missing",
  "output full",
]);

export const printerErrors = (errors) =>
  (errors ?? []).map((name) => ({
    label: capitalize(name),
    cls: PRINTER_FAULTS.has(name) ? "rmm-pill--negative" : "rmm-pill--warning",
  }));

// colourant names; two-word names come before their base colour
const SWATCHES = [
  ["light cyan", "#7dd3fc"],
  ["light magenta", "#f9a8d4"],
  ["light gr[ae]y", "#c4c8ce"],
  ["black", "#1f2328"],
  ["cyan", "#00a0dc"],
  ["magenta", "#d6007e"],
  ["yellow", "#facc15"],
  ["gr[ae]y", "#8a9099"],
  ["red", "#dc2626"],
  ["green", "#16a34a"],
  ["blue", "#2563eb"],
  ["orange", "#f97316"],
  ["violet", "#7c3aed"],
].map(([word, hex]) => [new RegExp(`\\b${word}\\b`, "i"), hex]);

// swatch from the colourant, else from words in the supply name; null = neutral
export function supplyColor(color, name) {
  for (const text of [color, name]) {
    const hit = text && SWATCHES.find(([re]) => re.test(text));
    if (hit) return hit[1];
  }
  return null;
}

// rows of /supplies/ with type and class from the last printer block
export function supplyRows(data) {
  const block = new Map((data?.printer?.supplies ?? []).map((s) => [s.key, s]));
  return (data?.supplies ?? []).map((s) => ({ ...block.get(s.key), ...s }));
}

// the toner cell: lowest known level first, then "some", then unknown
export function lowestSupply(supplies) {
  const rank = (s) =>
    typeof s.percent === "number" ? s.percent : s.state === "some" ? 101 : 102;
  let low = null;
  for (const s of supplies ?? []) if (!low || rank(s) < rank(low)) low = s;
  return low;
}

// a receptacle (waste toner) reports the space left
export function supplyLevel(s) {
  const space = s.class === "receptacle" ? "space " : "";
  if (typeof s.percent === "number") return `${s.percent}% ${space}left`;
  return s.state === "some" ? `some ${space}left` : "unknown";
}

// [[ISO date, percent], ...] in day order -> SVG path; one point draws nothing
export function sparkPath(history, width, height) {
  if (!(history?.length > 1)) return "";
  const start = Date.parse(history[0][0]);
  const span = Date.parse(history.at(-1)[0]) - start;
  return history
    .map(([day, percent], i) => {
      const x = ((Date.parse(day) - start) / span) * width;
      const y =
        1 + (1 - Math.min(100, Math.max(0, percent)) / 100) * (height - 2);
      return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}
