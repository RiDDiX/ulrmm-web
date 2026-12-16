<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, ref } from "vue";
import { useStore } from "vuex";
import { FILES_METHOD, pointVolumes } from "@/components/agents/imagingVolumes";
import { fmtBytes } from "@/utils/format";
import BackupLayoutSummary from "./BackupLayoutSummary.vue";
import { captureLabel } from "./backupOverview";
import {
  compressionText,
  fileCheckText,
  isVolumeMethod,
  pointLabel,
  pointMarks,
  pointTime,
  TRIGGERS,
} from "./backups";

const props = defineProps({
  row: { type: Object, required: true },
  verification: Object,
  synthetic: Boolean,
  now: Number,
});
const store = useStore();
const formatDate = computed(() => store.getters.formatDate);
const open = ref(false);
const marks = computed(() => pointMarks(props.row, props.now));
const verified = computed(() => props.row.status === "verified");
const isFiles = computed(() => props.row.native?.method === FILES_METHOD);
</script>
<template>
  <article class="point">
    <div class="point-row">
      <div class="point-date">
        <q-icon
          :name="
            verified
              ? 'check_circle'
              : row.status === 'failed'
                ? 'error'
                : 'schedule'
          "
          :color="
            verified
              ? 'positive'
              : row.status === 'failed'
                ? 'negative'
                : 'info'
          "
          size="19px"
          aria-hidden="true"
        />
        <div>
          <strong class="rmm-num">{{ formatDate(pointTime(row)) }}</strong>
          <div class="text-caption rmm-muted">
            {{ TRIGGERS[row.trigger] ?? TRIGGERS.manual }} ·
            {{ row.destination }}
          </div>
        </div>
      </div>
      <div class="point-tags">
        <span class="point-type">{{ captureLabel(row) }}</span>
        <span v-if="verified" class="point-type">{{
          synthetic ? "Synthetic full" : "Full"
        }}</span>
        <span
          v-else
          class="rmm-pill text-capitalize"
          :class="
            row.status === 'failed' ? 'rmm-pill--negative' : 'rmm-pill--info'
          "
          >{{ row.status }}</span
        >
        <span v-if="verified" class="sr-only">Verified</span>
        <span v-if="marks.locked" class="point-type lock"
          ><q-icon name="lock" />{{
            row.storage_v2?.lock_mode ? "WORM locked" : "Hold lock"
          }}
          <q-tooltip>Locked until {{ formatDate(row.locked_until) }}</q-tooltip>
        </span>
        <span v-if="row.storage_v2?.mode === 'zk'" class="point-type"
          ><q-icon name="vpn_key" />Zero-knowledge</span
        >
        <span
          v-if="verification?.boot === 'boot_verified'"
          class="rmm-pill rmm-pill--positive"
          >Boot verified</span
        >
        <span v-if="verification?.warning" class="rmm-pill rmm-pill--warning"
          >Check verification</span
        >
        <span v-if="row.protected" class="rmm-pill rmm-pill--info"
          >Protected</span
        >
        <span v-if="row.delete_after" class="rmm-pill rmm-pill--warning"
          >Deletion pending</span
        >
        <span v-if="marks.suspicious" class="rmm-pill rmm-pill--negative"
          >Abnormal change</span
        >
      </div>
      <span class="point-size rmm-num"
        >{{ fmtBytes(verified ? row.size : row.offset)
        }}<span class="sr-only">{{
          verified ? " stored" : " received"
        }}</span></span
      >
      <div class="point-actions">
        <slot name="actions" />
        <q-btn
          dense
          flat
          no-caps
          label="Details"
          :icon-right="open ? 'expand_less' : 'expand_more'"
          :aria-label="'Details of the point ' + formatDate(pointTime(row))"
          :aria-expanded="open"
          :aria-controls="'point-' + row.id"
          @click="open = !open"
        />
      </div>
    </div>
    <div v-if="row.reason" class="rmm-muted q-px-md q-pb-sm">
      {{ row.reason }}
    </div>
    <div :id="'point-' + row.id" v-show="open" class="point-detail">
      <template v-if="open">
        <div class="point-actions q-mb-md"><slot /></div>
        <div class="detail-grid">
          <div>
            <h5 class="rmm-label q-my-none">Capture</h5>
            <div>{{ pointLabel(row) }}</div>
            <div class="rmm-mono">{{ row.id }}</div>
            <div>{{ row.destination }} · {{ row.network_mode }}</div>
            <div v-if="row.native?.scope">{{ row.native.scope }}</div>
            <template v-if="isVolumeMethod(row.native?.method)">
              <div v-if="isFiles">
                Volumes · {{ pointVolumes(row.native).join(", ") }}
              </div>
              <div v-if="row.native.missing?.length">
                Not backed up on this device ·
                {{ row.native.missing.join(", ") }}
              </div>
              <div v-if="isFiles && row.native.report">
                Changed while read {{ row.native.report.changed }} · vanished
                {{ row.native.report.vanished }} · skipped
                {{ row.native.report.skipped }}
              </div>
            </template>
          </div>
          <div>
            <h5 class="rmm-label q-my-none">Storage and verification</h5>
            <div v-if="row.native?.encryption">{{ row.native.encryption }}</div>
            <div v-if="row.native?.storage_encryption">
              Server storage · {{ row.native.storage_encryption }}
            </div>
            <div>
              {{ compressionText(row) }}
              <template v-if="row.verified_at">
                · {{ row.size?.toLocaleString() }} stored bytes ·
                {{ row.raw_size?.toLocaleString() }} raw bytes
                <template v-if="row.native?.method">
                  · {{ row.new_bytes?.toLocaleString() }} new bytes</template
                >
              </template>
              <template v-else>
                · {{ row.offset?.toLocaleString() }} bytes received</template
              >
            </div>
            <div v-if="row.verified_at" style="overflow-wrap: anywhere">
              Verified {{ formatDate(row.verified_at) }} · Raw SHA-256
              {{ row.raw_sha256 || row.sha256 }}
            </div>
            <div v-if="row.status === 'verified' && row.native?.file_check">
              {{ fileCheckText(row.native.file_check) }}
            </div>
          </div>
          <div
            v-if="
              row.storage_v2 ||
              marks.locked ||
              row.delete_after ||
              marks.suspicious ||
              row.acknowledged_at
            "
          >
            <h5 class="rmm-label q-my-none">Protection and retention</h5>
            <div v-if="row.storage_v2">
              AES-256-GCM ·
              {{
                row.storage_v2.mode === "zk"
                  ? "Zero knowledge"
                  : "Central escrow"
              }}
              · {{ row.storage_v2.dedup_scope }} deduplication
              <template v-if="marks.locked">
                · {{ row.storage_v2.lock_mode }} lock</template
              >
            </div>
            <div v-if="marks.locked">
              <q-icon name="lock" size="14px" aria-hidden="true" />
              Locked until {{ formatDate(row.locked_until) }}: it cannot be
              deleted and retention keeps it.
            </div>
            <div v-if="row.delete_after">
              Deleted at {{ formatDate(row.delete_after) }} unless the deletion
              is cancelled · requested by
              {{ row.delete_requested_by || "an unknown user"
              }}<template v-if="row.delete_reason">
                · {{ row.delete_reason }}</template
              >
            </div>
            <div v-if="marks.suspicious">
              This point holds far more changed data than usual. Retention of
              this device and target deletes no point until it is acknowledged.
            </div>
            <div v-else-if="row.acknowledged_at">
              Abnormal change acknowledged by
              {{ row.acknowledged_by || "an unknown user" }},
              {{ formatDate(row.acknowledged_at) }}
            </div>
          </div>
        </div>
        <q-expansion-item
          v-if="row.native?.layout_summary"
          dense
          dense-toggle
          label="Disk layout"
          class="q-mt-xs"
        >
          <BackupLayoutSummary :native="row.native" />
        </q-expansion-item>
      </template>
    </div>
  </article>
</template>
<style scoped>
.point + .point {
  border-top: 1px solid var(--rmm-border);
}
.point-row {
  display: grid;
  align-items: center;
  grid-template-columns: minmax(190px, 1fr) minmax(160px, 1.5fr) 88px minmax(
      0,
      auto
    );
  gap: 16px;
  padding: 14px 16px;
}
.point-row:hover {
  background: var(--rmm-surface-2);
}
.point-date,
.point-tags,
.point-actions,
.point-type {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.point-date {
  flex-wrap: nowrap;
  gap: 10px;
}
.point-date strong {
  font-weight: 600;
}
.point-size {
  text-align: right;
  font-size: var(--rmm-fs-sm);
  font-weight: 600;
}
.point-type {
  color: var(--rmm-text-muted);
  background: var(--rmm-surface-3);
  padding: 3px 8px;
  border-radius: var(--rmm-radius-sm);
  font-weight: 500;
  font-size: var(--rmm-fs-xs);
}
.point-type.lock {
  color: var(--rmm-accent-text);
  background: var(--rmm-accent-soft);
}
.point-detail {
  padding: 16px;
  background: var(--rmm-surface-2);
  border-top: 1px solid var(--rmm-border);
}
.detail-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 16px;
  font-size: var(--rmm-fs-sm);
}
.detail-grid > div > div {
  margin-top: 6px;
}
@container (max-width: 1000px) {
  .point-row {
    grid-template-columns: 1fr auto;
    gap: 8px 12px;
  }
  .point-size {
    grid-area: 1 / 2;
  }
  .point-actions {
    justify-content: flex-end;
  }
}
@container (max-width: 650px) {
  .point-tags,
  .point-actions {
    grid-column: 1 / -1;
  }
  .point-actions {
    justify-content: start;
  }
  .point-row {
    padding: 12px;
  }
}
</style>
