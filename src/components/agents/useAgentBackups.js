// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { shallowRef, watch } from "vue";
import { endpoint } from "@/api/http";
import { SILENT_REQUEST_CONFIG } from "@/constants/constants";
import { ALERT_KINDS, runStatus } from "@/components/backups/backups";

const imaging = endpoint("/imaging");

export function backupBadge(row) {
  if (row.alerts.length)
    return {
      label: row.alerts.includes("stale") ? "Stale" : "Alert",
      cls: "rmm-pill--warning",
      tip: row.alerts.map((kind) => ALERT_KINDS[kind] ?? kind).join(", "),
    };
  if (row.run) return { ...runStatus(row.run.status), tip: row.run.step };
  if (!row.ready)
    return {
      label: "Not ready",
      cls: "rmm-pill--warning",
      tip: row.not_ready_reason,
    };
  return row.last_verified_at
    ? {
        label: "Verified",
        cls: "rmm-pill--positive",
        verified: row.last_verified_at,
      }
    : {
        label: "No point",
        cls: "rmm-pill--neutral",
        tip: "No verified backup",
      };
}

// /agents/ has no backup data. Read the role-filtered fleet in batches,
// stopping as soon as the current table page is covered. Retain only badges.
export function useAgentBackups(pageIds, denied) {
  const badges = shallowRef(new Map());
  let offset = 0;
  let total = Infinity;
  let expires = 0;
  watch(
    pageIds,
    async (ids, _, onCleanup) => {
      if (!ids.length || denied.value) return;
      const refresh = Date.now() >= expires;
      if (
        !refresh &&
        (offset >= total || ids.every((id) => badges.value.has(id)))
      )
        return;
      let current = true;
      onCleanup(() => {
        current = false;
      });
      const next = refresh ? new Map() : new Map(badges.value);
      let start = refresh ? 0 : offset;
      let end = refresh ? Infinity : total;
      try {
        while (start < end && ids.some((id) => !next.has(id))) {
          const page = await imaging.get("/fleet/", {
            ...SILENT_REQUEST_CONFIG,
            params: { limit: 500, offset: start },
          });
          if (!current) return;
          for (const row of page.rows) next.set(row.agent_id, backupBadge(row));
          end = page.total;
          start += page.rows.length;
          if (!page.rows.length) break;
        }
        badges.value = next;
        offset = start;
        total = end;
        if (refresh) expires = Date.now() + 120_000;
      } catch (error) {
        if (!current) return;
        denied.value = error.response?.status === 403;
        badges.value = new Map();
        expires = 0;
      }
    },
    { immediate: true },
  );
  return badges;
}
