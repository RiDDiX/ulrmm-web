<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useQuasar } from "quasar";
import { useStore } from "vuex";
import { endpoint } from "@/api/http";
import BackupLimits from "./BackupLimits.vue";
import { backupLimits } from "./backups";
import { serverErrors } from "@/components/vault/stepUp";
import { durationText, fmtBytes, NO_VALUE } from "@/utils/format";
import { notifyError, notifySuccess } from "@/utils/notify";
import {
  dedupRatio,
  hookName,
  mergeLog,
  msText,
  pollDecision,
  runActive,
  runProgress,
  runStatus,
  runThroughput,
  stageTimes,
  storageDiagnosis,
  warningText,
} from "./backups";

const props = defineProps({
  agentId: { type: String, required: true },
  // a run object of the device answer
  run: { type: Object, required: true },
  canManage: Boolean,
});
const emit = defineEmits(["ended"]);
const $q = useQuasar();
const store = useStore();
const formatDate = computed(() => store.getters.formatDate);
const api = endpoint("/imaging");
const STEPS = {
  snapshot: "Snapshot",
  scan: "Scan",
  transfer: "Transfer",
  verify: "Verify",
  cleanup: "Cleanup",
};
const PAUSES = {
  network: "network lost",
  battery: "on battery",
  manual: "operator request",
};

const detail = ref(props.run);
const log = ref({ lines: [], next: 0 });
const error = ref("");
const cancelling = ref(false);
const limits = ref(null),
  adjusting = ref(false);
async function control(body) {
  const id = detail.value.id;
  adjusting.value = true;
  try {
    const result = await api.post(
      `/agents/${props.agentId}/runs/${id}/control/`,
      body,
      { silent: true },
    );
    if (detail.value.id !== id) return;
    detail.value = {
      ...detail.value,
      paused_by_user: result.paused,
      limits: result.limits,
    };
    limits.value = null;
    notifySuccess("Changes apply at the next agent report");
    poll();
  } catch (e) {
    notifyError(serverErrors(e).message);
  } finally {
    adjusting.value = false;
  }
}
let timer = null,
  current = props.run.id,
  inFlight = false,
  queued = false;

const counters = computed(() => detail.value.counters ?? {});
const progress = computed(() => runProgress(counters.value));
const permille = (v) =>
  Number.isFinite(v) ? `${(v / 10).toFixed(1)} %` : NO_VALUE;
// recomputed with each poll's answer; a running run counts up to now
const throughput = computed(() => runThroughput(detail.value));
const perSecond = (v) => (v === undefined ? NO_VALUE : `${fmtBytes(v)}/s`);
const storage = computed(() => storageDiagnosis(counters.value));
const stages = computed(() => stageTimes(counters.value));

// one request at a time; a cancel, a new run or a timer during a request
// polls again right after it
async function poll() {
  clearTimeout(timer);
  if (inFlight) return void (queued = true);
  inFlight = true;
  const id = current;
  const from = log.value.next;
  const was = runActive(detail.value);
  let decision = "stop";
  try {
    const reply = await api.get(`/agents/${props.agentId}/runs/${id}/`, {
      params: { log_from: from },
      silent: true,
    });
    if (id === current) {
      detail.value = reply;
      log.value = mergeLog(log.value, reply, from);
      error.value = "";
      decision = pollDecision(was, reply);
    }
  } catch (e) {
    if (id === current) {
      error.value = serverErrors(e).message;
      decision = pollDecision(was, null, e?.response?.status ?? -1);
    }
  }
  inFlight = false;
  if (current === null) return;
  if (decision === "ended") emit("ended", detail.value);
  if (queued) {
    queued = false;
    poll();
  } else if (decision === "again") timer = setTimeout(poll, 3000);
}

watch(
  () => props.run.id,
  (id) => {
    current = id;
    limits.value = null;
    detail.value = props.run;
    log.value = { lines: [], next: 0 };
    poll();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  current = null;
  clearTimeout(timer);
});

async function cancel() {
  cancelling.value = true;
  try {
    detail.value = {
      ...detail.value,
      ...(await api.post(
        `/agents/${props.agentId}/runs/${detail.value.id}/cancel/`,
        {},
        { silent: true },
      )),
    };
    notifySuccess("Cancel requested");
    // an offline device's run ends in this call, the poll would not say so
    if (!runActive(detail.value)) emit("ended", detail.value);
    poll();
  } catch (e) {
    notifyError(serverErrors(e).message);
  } finally {
    cancelling.value = false;
  }
}
function confirmCancel() {
  $q.dialog({
    title: "Cancel backup run?",
    message:
      "The run stops. Data already received from a device that is offline is discarded.",
    ok: { label: "Cancel run", color: "negative" },
    cancel: { label: "Keep running", flat: true },
  }).onOk(cancel);
}
</script>

<template>
  <section class="backup-run q-mt-md" :aria-labelledby="`run-${detail.id}`">
    <div class="row items-center q-gutter-sm">
      <h4 :id="`run-${detail.id}`" class="rmm-label q-my-none">
        Backup run {{ formatDate(detail.created_at) }}
      </h4>
      <span class="rmm-pill" :class="runStatus(detail.status).cls">{{
        runStatus(detail.status).label
      }}</span>
      <span v-if="detail.step" class="rmm-muted"
        >Step {{ STEPS[detail.step] ?? detail.step }}</span
      >
      <span v-if="detail.status === 'paused'" class="rmm-muted"
        >Paused, {{ PAUSES[detail.pause_reason] ?? detail.pause_reason }}</span
      >
      <q-space />
      <template
        v-if="
          canManage &&
          runActive(detail) &&
          detail.limits &&
          detail.step !== 'verify' &&
          !detail.cancel_requested
        "
      >
        <q-btn
          flat
          dense
          no-caps
          :icon="detail.paused_by_user ? 'play_arrow' : 'pause'"
          :label="detail.paused_by_user ? 'Resume' : 'Pause'"
          :loading="adjusting"
          @click="control({ paused: !detail.paused_by_user })"
        />
        <q-btn
          flat
          dense
          no-caps
          icon="tune"
          label="Run limits"
          @click="limits = backupLimits(detail.limits)"
        />
        <q-dialog :model-value="!!limits" @hide="limits = null">
          <q-card
            v-if="limits"
            class="q-pa-md"
            style="width: 560px; max-width: 95vw"
          >
            <h4 class="rmm-label">Limits for this run</h4>
            <BackupLimits v-model="limits" />
            <q-card-actions align="right">
              <q-btn flat no-caps v-close-popup label="Cancel" />
              <q-btn
                no-caps
                color="primary"
                label="Apply"
                :loading="adjusting"
                @click="control({ limits })"
              /> </q-card-actions
          ></q-card>
        </q-dialog>
      </template>
      <q-btn
        v-if="canManage && runActive(detail)"
        flat
        dense
        no-caps
        color="negative"
        label="Cancel run"
        :loading="cancelling"
        :disable="detail.cancel_requested"
        @click="confirmCancel"
      />
    </div>
    <p v-if="detail.cancel_requested && runActive(detail)" role="status">
      Cancel requested; the agent stops at its next report.
    </p>
    <p v-if="detail.reason" class="q-my-xs">{{ detail.reason }}</p>
    <p v-if="detail.cancelled_by" class="rmm-muted q-my-xs">
      Cancelled by {{ detail.cancelled_by }}.
    </p>
    <p v-if="error" class="text-negative" role="alert">{{ error }}</p>
    <q-linear-progress
      v-if="runActive(detail) && progress !== null"
      :value="progress"
      size="8px"
      class="q-my-xs"
      :aria-label="`${Math.round(progress * 100)} percent read`"
    />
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
        {{ counters.blocks_written ?? counters.blocks_new ?? NO_VALUE }} new of
        {{ counters.blocks_read ?? NO_VALUE }} read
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
    <section
      v-if="counters.snapshot_engine"
      class="q-mt-md"
      aria-label="Snapshot details"
    >
      <div class="text-weight-medium">Snapshot and change tracking</div>
      <div class="backup-run__counters">
        <span
          >{{ counters.snapshot_engine }} ·
          {{ msText(counters.snapshot_ms) }}</span
        >
        <span>Consistency {{ counters.app_consistency_status }}</span>
        <span>CBT {{ counters.cbt_mode }}</span>
        <span
          >Unallocated blocks skipped
          {{ counters.blocks_skipped_unallocated ?? NO_VALUE }}</span
        >
        <span v-if="counters.cache_peak_bytes != null"
          >Peak staging budget {{ fmtBytes(counters.cache_peak_bytes) }}</span
        >
      </div>
      <div
        v-if="counters.cbt_fallback_reason"
        class="q-mt-xs text-warning"
        role="status"
      >
        Fallback · {{ counters.cbt_fallback_reason }}
      </div>
      <q-markup-table
        v-if="counters.vss_writers?.length"
        flat
        dense
        wrap-cells
        class="q-mt-sm"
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
    </section>
    <div v-if="stages.length" class="q-mt-xs" role="group" aria-label="Stages">
      <div class="text-caption rmm-muted">
        Times are summed across workers and streams. Upload round trips include
        storage writes and syncs. Stages can overlap.
      </div>
      <div class="backup-run__counters">
        <span v-for="stage in stages" :key="stage.key"
          >{{ stage.label }} {{ msText(stage.ms) }}</span
        >
      </div>
    </div>
    <div v-if="'storage_fs' in counters" class="text-caption q-mt-xs">
      Storage filesystem {{ counters.storage_fs || "unknown" }}
      <template v-if="storage">
        · write and fsync took {{ storage.percent }}% of upload time</template
      >
    </div>
    <q-banner
      v-if="storage?.warn"
      class="bg-warning text-black q-mt-sm"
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
    <pre
      v-if="log.lines.length"
      class="backup-run__log"
      aria-label="Run log"
      tabindex="0"
      >{{ log.lines.join("\n") }}</pre
    >
  </section>
</template>

<style scoped>
.backup-run__counters {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: var(--rmm-fs-xs);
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
