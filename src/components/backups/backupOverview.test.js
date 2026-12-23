// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { createStore } from "vuex";
import { Quasar } from "quasar";
import BackupOverview from "./BackupOverview.vue";
import BackupRunDetails from "./BackupRunDetails.vue";
import BackupRunPanel from "./BackupRunPanel.vue";
import BackupPoint from "./BackupPoint.vue";
import {
  backupOverview,
  verificationSummary,
  captureLabel,
  trackingLabel,
} from "./backupOverview";

vi.mock("@/api/http", () => ({
  endpoint: () => ({ get: async () => ({ status: "succeeded", log: [] }) }),
}));

function render(component, props, admin = true) {
  const app = createSSRApp(component, props);
  const context = { req: { headers: {} } };
  app.use(Quasar, {}, context);
  app.use(
    createStore({
      state: { is_superuser: admin },
      getters: { formatDate: () => (value) => value },
    }),
  );
  return renderToString(app, context);
}

const point = {
  status: "verified",
  id: "p1",
  created_at: "2026-12-10T01:00Z",
  verified_at: "2026-12-10T01:23Z",
  raw_size: 9000,
  size: 3000,
  locked_until: "2027-01-01T00:00Z",
  storage_v2: { mode: "escrow", lock_mode: "compliance", lock_days: 30 },
};
const run = {
  id: "r1",
  image: point.id,
  status: "succeeded",
  started_at: point.created_at,
  ended_at: point.verified_at,
  counters: { cbt_mode: "usn_journal" },
};
const info = {
  images: [point],
  runs: [run],
  storage: { configured: true },
  capability: { supported: true },
  ready: true,
  config: { next_run: "2026-12-11T01:00Z" },
  policy: { name: "Daily servers" },
  can_manage: true,
  can_restore: true,
};
const now = Date.parse("2026-12-10T03:00Z");
const overview = (device, verification) =>
  render(BackupOverview, {
    info: device,
    summary: backupOverview(device, now),
    writable: true,
    verification,
  });

describe("device backup overview", () => {
  it("uses snapshot order, counts only verified points and matches durations by image", () => {
    const older = {
      ...point,
      id: "old",
      snapshot_at: "2026-12-08T01:00Z",
      locked_until: null,
    };
    const images = [{ id: "pending", status: "uploading" }, older, point];
    const summary = backupOverview({ ...info, images }, now);
    expect(summary).toMatchObject({
      count: 2,
      locked: 1,
      latest: point,
      oldest: older,
      duration: 1380,
      ratio: "3.0",
      tracking: "USN-CBT",
    });
    expect(images[0].id).toBe("pending");
    expect(
      backupOverview({ ...info, images: [older] }, now).duration,
    ).toBeUndefined();
  });

  it("shows failed, suspicious and stale protection without hiding the last usable point", () => {
    for (const device of [
      { ...info, images: [{ status: "failed" }, point] },
      { ...info, images: [{ ...point, suspicious_at: point.created_at }] },
      { ...info, effective: { fields: { rpo_hours: { value: 1 } } } },
      { ...info, ready: false },
    ])
      expect(backupOverview(device, now)).toMatchObject({
        health: { label: "Warning" },
        latest: { id: "p1" },
      });
  });

  it("distinguishes capture mode from change tracking", () => {
    expect(captureLabel({ capture_manifest: { mode: "files" } })).toBe("Files");
    expect(captureLabel({ capture_manifest: { mode: "partition" } })).toBe(
      "Volume",
    );
    expect(
      trackingLabel({ cbt_mode: "bitmap_hash", snapshot_engine: "VSS" }),
    ).toBe("VSS-Bitmap");
    expect(trackingLabel({ cbt_mode: "btrfs_diff" })).toBe("Btrfs");
  });

  it("renders a healthy backup and separate boot and scrub evidence", async () => {
    const verification = verificationSummary([
      {
        action: "boot",
        status: "boot_verified",
        result: { screenshot: "private image" },
      },
      { action: "scrub", status: "verified", created_at: point.verified_at },
    ]);
    const html = await overview(info, verification);
    for (const text of [
      "Protected",
      "Daily servers",
      "AES-256-GCM Escrow",
      "USN-CBT",
      "Duration 23m",
      point.created_at,
      info.config.next_run,
      "1 locked",
      "3.0:1",
      "Boot verified",
      "Scrub verified",
      "Preview QEMU boot screenshot",
      "Backup now",
      "Restore",
      "Settings",
    ])
      expect(html).toContain(text);
    expect(JSON.stringify(verification)).not.toContain("private image");
    expect(
      await overview(
        info,
        verificationSummary([{ action: "boot", status: "boot_timeout" }]),
      ),
    ).toContain("Warning");
  });

  it("leaves scheduled restore tests to their own line", () => {
    const test = { action: "boot", status: "boot_timeout", scheduled: true };
    expect(verificationSummary([test])).toMatchObject({
      boot: undefined,
      warning: false,
    });
    const manual = {
      action: "boot",
      status: "boot_verified",
      result: { screenshot: "x" },
    };
    expect(verificationSummary([test, manual])).toMatchObject({
      boot: "boot_verified",
      preview: true,
      warning: false,
    });
  });

  it("reports a pending boot only while a boot job exists", async () => {
    const queued = await overview(
      info,
      verificationSummary([{ action: "boot", status: "queued" }]),
    );
    expect(queued).toContain("Boot pending");
    const none = await overview(info, verificationSummary([]));
    expect(none).not.toContain("Boot pending");
    expect(none).toContain("Blocks verified");
  });

  it("keeps locked zero-knowledge operations and hashes out of the overview", async () => {
    const row = {
      ...point,
      storage_v2: { mode: "zk", lock_mode: "compliance", lock_days: 30 },
      raw_sha256: "secret hash",
    };
    const html = await overview({ ...info, images: [row] });
    expect(html).toContain("Zero-knowledge");
    expect(html).toContain("Key required");
    expect(html).not.toContain("Boot verified");
    const card = await render(BackupPoint, { row, now });
    expect(card).toContain("WORM locked");
    expect(card).toContain('aria-expanded="false"');
    expect(card).not.toContain("secret hash");
    expect(card).not.toContain("Passphrase");
  });

  it("calls a lock without WORM days a hold", async () => {
    const row = {
      ...point,
      storage_v2: { mode: "escrow", lock_mode: "governance", lock_days: 0 },
    };
    const card = await render(BackupPoint, { row, now });
    expect(card).toContain("Hold lock");
    expect(card).not.toContain("WORM");
  });

  it("keeps an empty device unprotected and disables restore", async () => {
    const html = await overview({ ...info, images: [], runs: [] });
    expect(html).toContain("Unprotected");
    expect(html).toContain("No snapshots yet");
    expect(html).toContain("Never");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>[^]*?Restore/);
    expect(html).not.toContain("Blocks verified");
  });

  it("does not offer privileged actions to a read-only viewer", async () => {
    const html = await render(
      BackupOverview,
      {
        info: { ...info, can_restore: false, can_manage: false },
        summary: backupOverview(info, now),
      },
      false,
    );
    expect(html).not.toContain("Backup now");
    expect(html).not.toContain("Restore");
    expect(html).not.toContain("View scrub");
    expect(html).toContain("Refresh backups");
  });

  it("shows progress, live rate and controls only on an active run", async () => {
    const props = {
      agentId: "device",
      canManage: true,
      run: {
        ...run,
        status: "running",
        step: "transfer",
        limits: {},
        counters: { bytes_read: 2, expected_bytes: 5, rate: 2 ** 21, eta: 120 },
      },
    };
    const html = await render(BackupRunPanel, props);
    for (const text of [
      "Uploading",
      "40%",
      "2.0 MiB/s",
      "ETA 2m",
      "Pause",
      "Cancel run",
    ])
      expect(html).toContain(text);
    expect(html).not.toContain("Pipeline timings");
    expect(
      await render(BackupRunPanel, { ...props, canManage: false }),
    ).not.toContain("Cancel run");
    expect(
      await render(BackupRunPanel, {
        ...props,
        run: { ...props.run, status: "paused", paused_by_user: true },
      }),
    ).toContain("Resume");
    expect(await render(BackupRunPanel, { ...props, run })).not.toContain(
      "Active backup",
    );
  });

  it("shows eight timings, VSS and the measured cache limit, warning only for a slow share", async () => {
    const diagnostics = (fs) =>
      render(BackupRunDetails, {
        detail: {
          counters: {
            storage_fs: fs,
            snapshot_ms: 10,
            read_ms: 50,
            hash_dedup_ms: 20,
            compress_ms: 14,
            encrypt_ms: 33,
            net_transfer_ms: 100,
            ingest_write_ms: 45,
            fsync_ms: 12,
            snapshot_engine: "VSS",
            cache_peak_bytes: 2 ** 26,
            vss_writers: [
              { name: "System writer", state: "Stable", included: true },
            ],
          },
        },
        cacheLimit: 128,
        lines: [],
      });
    const html = await diagnostics("9p");
    expect(html).toContain("Slow storage on 9p");
    expect(html.match(/class="stage rmm-num"/g)).toHaveLength(8);
    expect(html).toContain("System writer");
    expect(html).toContain("64.0 MiB");
    expect(html).toContain("of 128 MiB");
    expect(await diagnostics("ext4")).not.toContain("Slow storage");
  });
});
