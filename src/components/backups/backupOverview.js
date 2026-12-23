// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { FILES_METHOD } from "@/components/agents/imagingVolumes";
import { pointMarks, pointTime, runActive, VSS_METHOD } from "./backups";

export function captureLabel(point) {
  const mode = point.capture_manifest?.mode ?? point.storage_v2?.capture?.mode;
  if (mode === "partition") return "Volume";
  if (
    mode === "files" ||
    (mode !== "disk" && point.native?.method === FILES_METHOD)
  )
    return "Files";
  return "Bare-metal";
}

export function trackingLabel(counters, method) {
  const mode = counters?.cbt_mode;
  if (mode === "bitmap_hash")
    return method === VSS_METHOD || /vss/i.test(counters.snapshot_engine)
      ? "VSS-Bitmap"
      : "Bitmap";
  return (
    {
      usn_journal: "USN-CBT",
      btrfs_diff: "Btrfs",
      zfs_diff: "ZFS",
      blksnap: "blksnap",
      raw_full: "Full scan",
    }[mode] ?? mode
  );
}

// Creation order can differ from snapshot order.
// A later block recheck changes verified_at, so only a matching run gives duration.
export function backupOverview(info, now = Date.now()) {
  const points = info.images
    .filter((p) => p.status === "verified")
    .sort((a, b) => Date.parse(pointTime(b)) - Date.parse(pointTime(a)));
  const latest = points[0];
  const runs = info.runs ?? [];
  const run =
    latest &&
    runs.find((r) => r.image === latest.id && r.status === "succeeded");
  const duration =
    run && (Date.parse(run.ended_at) - Date.parse(run.started_at)) / 1000;
  const rpo = info.effective?.fields?.rpo_hours?.value;
  const lastRun = runs.find((r) => !runActive(r));
  const warning =
    !info.storage.configured ||
    !info.capability.supported ||
    info.ready === false ||
    info.sync?.state === "error" ||
    info.hold ||
    info.hooks_suspended?.length ||
    info.images.some((p) => pointMarks(p, now).suspicious) ||
    info.images[0]?.status === "failed" ||
    latest?.delete_after ||
    (info.restore_tests?.[0]?.result === "failed" &&
      info.effective?.fields?.restore_test_days?.value > 0) ||
    ["failed", "interrupted"].includes(lastRun?.status) ||
    lastRun?.warnings?.length ||
    (latest && rpo > 0 && now - Date.parse(pointTime(latest)) > rpo * 3600000);
  const health = !latest
    ? { label: "Unprotected", color: "negative", icon: "shield" }
    : warning
      ? { label: "Warning", color: "warning", icon: "warning_amber" }
      : { label: "Protected", color: "positive", icon: "verified_user" };
  return {
    health,
    latest,
    duration,
    count: points.length,
    oldest: points.at(-1),
    locked: points.filter((p) => pointMarks(p, now).locked).length,
    ratio:
      latest?.size > 0 && latest.raw_size > 0
        ? (latest.raw_size / latest.size).toFixed(1)
        : null,
    tracking: trackingLabel(run?.counters, latest?.native?.method),
  };
}

// Jobs are newest first and only available after the recovery access check.
// Keep status metadata only. Screenshots and logs stay in the recovery dialog.
// A scheduled restore test has its own line and its own rule for a warning.
export function verificationSummary(jobs) {
  const boot = jobs.find((j) => j.action === "boot" && !j.scheduled);
  const scrub = jobs.find((j) => j.action === "scrub");
  return {
    boot: boot?.status,
    preview: !!boot?.result?.screenshot,
    scrub: scrub?.status,
    scrubAt: scrub?.created_at,
    warning: [boot, scrub].some((j) =>
      ["failed", "boot_failed", "boot_timeout", "structure_only"].includes(
        j?.status,
      ),
    ),
  };
}
