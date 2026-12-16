<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed } from "vue";
import HelpTip from "@/components/ui/HelpTip.vue";
import { durationText, fmtBytes, NO_VALUE } from "@/utils/format";
import {
  dedupRatio,
  hookName,
  msText,
  runThroughput,
  stageTimes,
  storageDiagnosis,
  warningText,
} from "./backups";

const props = defineProps({
  detail: { type: Object, required: true },
  lines: { type: Array, required: true },
  cacheLimit: Number,
});
const counters = computed(() => props.detail.counters ?? {});
const permille = (v) =>
  Number.isFinite(v) ? `${(v / 10).toFixed(1)} %` : NO_VALUE;
// recomputed with each poll's answer; a running run counts up to now
const throughput = computed(() => runThroughput(props.detail));
const perSecond = (v) => (v === undefined ? NO_VALUE : `${fmtBytes(v)}/s`);
const storage = computed(() => storageDiagnosis(counters.value));
const stages = computed(() => stageTimes(counters.value));

const longest = computed(() => Math.max(1, ...stages.value.map((s) => s.ms)));
const capacity = computed(() => props.cacheLimit * 2 ** 20);
</script>
<template>
  <div class="diagnostics">
    <q-banner
      v-if="storage?.warn"
      class="rmm-banner-warning"
      dense
      rounded
      role="status"
    >
      <template #avatar
        ><q-icon name="warning_amber" aria-hidden="true"
      /></template>
      Slow storage on {{ counters.storage_fs }}. Writes and fsync account for at
      least half the upload time. Check share latency and compare with local
      storage.
    </q-banner>

    <div class="run-grid">
      <section
        v-if="stages.length || 'storage_fs' in counters"
        aria-label="Stages"
      >
        <h4 class="rmm-card__title q-mb-md">
          Pipeline timings
          <HelpTip
            text="Each bar compares worker time with the longest stage. Stages overlap. Upload round trips include storage writes and syncs."
          />
        </h4>
        <div v-for="stage in stages" :key="stage.key" class="stage rmm-num">
          <span>{{ stage.label }}</span>
          <q-linear-progress
            rounded
            size="8px"
            :value="stage.ms / longest"
            :color="
              ['ingest_write_ms', 'fsync_ms'].includes(stage.key)
                ? 'info'
                : 'primary'
            "
            aria-hidden="true"
          />
          <strong>{{ msText(stage.ms) }}</strong>
        </div>
        <div
          v-if="'storage_fs' in counters"
          class="text-caption rmm-muted q-mt-md"
        >
          Storage filesystem {{ counters.storage_fs || "unknown" }}
          <template v-if="storage">
            · write and fsync took {{ storage.percent }}% of upload
            time</template
          >
        </div>
      </section>
      <section
        v-if="
          counters.snapshot_engine ||
          counters.cbt_mode ||
          counters.cbt_fallback_reason ||
          counters.cache_peak_bytes != null
        "
        aria-label="Snapshot details"
      >
        <h4 class="rmm-card__title q-mb-md">Snapshot and change tracking</h4>
        <div class="rmm-kv">
          <span>Snapshot</span
          ><strong>{{ counters.snapshot_engine || NO_VALUE }}</strong>
          <span>Consistency</span
          ><strong>{{ counters.app_consistency_status || NO_VALUE }}</strong>
          <span>CBT</span><strong>{{ counters.cbt_mode || NO_VALUE }}</strong>
          <span>Unallocated blocks skipped</span
          ><strong>{{
            counters.blocks_skipped_unallocated ?? NO_VALUE
          }}</strong>
        </div>
        <q-banner
          v-if="counters.cbt_fallback_reason"
          class="rmm-banner-warning q-mt-sm"
          dense
          role="status"
        >
          Fallback · {{ counters.cbt_fallback_reason }}
        </q-banner>
        <div v-if="counters.cache_peak_bytes != null" class="q-mt-md">
          <div class="row justify-between">
            <span class="rmm-label">Peak staging cache</span>
            <strong
              >{{ (counters.cache_peak_bytes / 2 ** 20).toFixed(1) }} MiB
              <template v-if="capacity"
                >of {{ cacheLimit }} MiB</template
              ></strong
            >
          </div>
          <q-linear-progress
            v-if="capacity"
            class="q-mt-sm"
            rounded
            size="8px"
            color="info"
            :value="Math.min(1, counters.cache_peak_bytes / capacity)"
            aria-label="Peak staging cache use"
          />
        </div>
      </section>
    </div>
    <q-markup-table
      v-if="counters.vss_writers?.length"
      flat
      dense
      wrap-cells
      class="rmm-table writers"
      bordered
      aria-label="VSS writers"
    >
      <thead>
        <tr>
          <th class="text-left">VSS writer</th>
          <th>State</th>
          <th>Error code</th>
          <th>Scope</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(writer, i) in counters.vss_writers" :key="i">
          <td>{{ writer.name }}</td>
          <td class="text-center">{{ writer.state }}</td>
          <td class="text-center">{{ writer.error || NO_VALUE }}</td>
          <td class="text-center">
            {{ writer.included ? "Included" : "Ignored" }}
          </td>
        </tr>
      </tbody>
    </q-markup-table>

    <q-expansion-item
      dense
      label="Transfer and efficiency"
      icon="speed"
      class="run-more"
    >
      <div class="backup-run__counters">
        <span
          >Read {{ fmtBytes(counters.bytes_read) }}
          <template v-if="counters.expected_bytes"
            >of {{ fmtBytes(counters.expected_bytes) }}</template
          ></span
        >
        <span>Sent {{ fmtBytes(counters.bytes_sent) }}</span>
        <span v-if="counters.bytes_transferred != null"
          >New block payload {{ fmtBytes(counters.bytes_transferred) }}</span
        >
        <span
          >Rate
          {{ counters.rate ? `${fmtBytes(counters.rate)}/s` : NO_VALUE }}</span
        >
        <span>Remaining {{ durationText(counters.eta) }}</span>
        <span
          >Blocks
          {{ counters.blocks_written ?? counters.blocks_new ?? NO_VALUE }} new
          of {{ counters.blocks_read ?? NO_VALUE }} read
          <template v-if="counters.blocks_deduped != null">
            · {{ counters.blocks_deduped }} reused</template
          ></span
        >
        <span>Deduplicated {{ permille(counters.dedup_permille) }}</span>
        <span
          >Compression saved {{ permille(counters.compression_permille) }}</span
        >
        <span>Dedup ratio {{ dedupRatio(counters) ?? NO_VALUE }}</span>
        <span
          >Average read {{ perSecond(throughput?.read) }} · sent
          {{ perSecond(throughput?.sent) }}</span
        >
        <span v-if="counters.workers || counters.streams"
          >Workers {{ counters.workers ?? 0 }} · upload streams
          {{ counters.streams ?? 0 }}</span
        >
      </div>
    </q-expansion-item>
    <ul v-if="detail.warnings?.length" class="q-my-xs" aria-label="Warnings">
      <li v-for="(w, index) in detail.warnings" :key="index">
        <q-icon name="warning_amber" color="warning" aria-hidden="true" />
        <span class="sr-only">Warning:</span> {{ warningText(w) }}
      </li>
    </ul>
    <p v-if="detail.output_hidden && detail.hooks?.length" class="rmm-muted">
      Hook output hidden: your role cannot run scripts on this device.
    </p>
    <q-list
      v-if="detail.hooks?.length"
      dense
      separator
      bordered
      class="q-my-xs"
      aria-label="Hook results"
    >
      <q-expansion-item
        v-for="(h, index) in detail.hooks"
        :key="index"
        dense
        :label="`${h.phase} · ${hookName(h)} · ${h.status}`"
        :caption="`exit ${h.exit_code ?? NO_VALUE} · ${((h.duration_ms ?? 0) / 1000).toFixed(1)} s · ${h.sha256?.slice(0, 12) ?? ''}`"
      >
        <pre
          v-if="h.stdout"
          class="backup-run__log"
          aria-label="Hook output"
          tabindex="0"
          >{{ h.stdout }}</pre
        >
        <pre
          v-if="h.stderr"
          class="backup-run__log"
          aria-label="Hook error output"
          tabindex="0"
          >{{ h.stderr }}</pre
        >
      </q-expansion-item>
    </q-list>

    <q-expansion-item
      v-if="lines.length"
      dense
      icon="terminal"
      label="Run log"
      class="run-more"
    >
      <pre class="backup-run__log" aria-label="Run log" tabindex="0">{{
        lines.join("\n")
      }}</pre>
    </q-expansion-item>
  </div>
</template>
<style scoped>
.diagnostics {
  display: grid;
  gap: 16px;
  margin-top: 16px;
  font-size: var(--rmm-fs-sm);
  overflow-wrap: anywhere;
}
.run-grid h4 {
  white-space: normal;
  margin-bottom: 12px;
}
.diagnostics > *,
.run-grid > * {
  min-width: 0;
}
.run-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
  gap: 24px;
}
.stage {
  display: grid;
  grid-template-columns: minmax(100px, 1fr) 1.4fr 60px;
  gap: 10px;
  align-items: center;
  margin: 8px 0;
}
.stage strong {
  text-align: right;
}
.run-more {
  border: 1px solid var(--rmm-border);
  border-radius: var(--rmm-radius-sm);
}
.writers :deep(.q-table) {
  table-layout: fixed;
}
.writers :deep(:is(th, td)) {
  padding: 6px;
  white-space: normal;
}
.backup-run__counters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 12px;
  padding: 16px;
  background: var(--rmm-surface-2);
}
.backup-run__log {
  max-height: 240px;
  margin: 4px 0;
  padding: 8px;
  overflow: auto;
  font-size: var(--rmm-fs-xs);
  white-space: pre-wrap;
  background: var(--rmm-bg);
  border: 1px solid var(--rmm-border);
  border-radius: 6px;
}
</style>
