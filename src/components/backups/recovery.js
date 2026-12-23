// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { restoreTestText } from "./backups";

export function recoveryRequest(form) {
  const { devices, services, ...options } = form;
  const mapping = {};
  for (const pair of devices
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const match = /^([A-Za-z0-9-]{1,80})\s*=\s*([A-Za-z0-9-]{1,80})$/.exec(
      pair,
    );
    if (!match || Object.hasOwn(mapping, match[1]))
      throw new Error("Enter one unique old ID = new ID per line.");
    mapping[match[1]] = match[2];
  }
  return {
    ...options,
    pin: options.pin.trim().replaceAll(":", ""),
    mapping,
    services: services
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export function skippedPercent(result) {
  if (!result.blocks_compared) return "Full write";
  return `${((result.blocks_matched_skipped / result.blocks_compared) * 100).toFixed(2)}% skipped`;
}

export const activeJob = (job) =>
  ["preparing", "queued", "running"].includes(job.status);

export function jobColor({ status, result }) {
  if (result?.result === "inconclusive") return "warning";
  if (["restored", "verified", "boot_verified", "ready"].includes(status))
    return "positive";
  if (["failed", "boot_failed"].includes(status)) return "negative";
  return status === "boot_timeout" ? "warning" : "grey-8";
}

// one boot runs at a time on the server
export function jobText(job) {
  if (job.action === "boot" && job.status === "queued")
    return (
      job.result.detail ||
      "Waiting. It starts when a running restore test or boot check has ended."
    );
  return job.result.reason ? restoreTestText(job.result) : job.result.detail;
}

// files and export jobs keep a decrypted file on the server until deleted
export const artifactJob = (job) =>
  ["files", "export"].includes(job.action) && job.status === "ready";

export function timeLeft(end, now) {
  const s = Math.max(0, Math.ceil((end - now) / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export async function saveRecovery(name, request) {
  const handle = window.showSaveFilePicker
    ? await window.showSaveFilePicker({ suggestedName: name })
    : null;
  const data = await request(
    handle
      ? { adapter: "fetch", responseType: "stream" }
      : { responseType: "blob" },
  );
  if (!data) return;
  if (handle) {
    const out = await handle.createWritable();
    await data.pipeTo(out);
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
