<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useQuasar } from "quasar";
import { useStore } from "vuex";
import { endpoint } from "@/api/http";
import BackupLimits from "./BackupLimits.vue";
import BackupRunDetails from "./BackupRunDetails.vue";
import { serverErrors } from "@/components/vault/stepUp";
import { durationText, fmtBytes, NO_VALUE } from "@/utils/format";
import { notifyError, notifySuccess } from "@/utils/notify";
import {
  backupLimits,
  mergeLog,
  pollDecision,
  runActive,
  runProgress,
  runStatus,
} from "./backups";

const props = defineProps({
  agentId: { type: String, required: true },
  // a run object of the device answer
  run: { type: Object, required: true },
  canManage: Boolean,
  history: Boolean,
  cacheLimit: Number,
});
const emit = defineEmits(["ended"]);
const $q = useQuasar();
const store = useStore();
const formatDate = computed(() => store.getters.formatDate);
const api = endpoint("/imaging");
const STEPS = {
  snapshot: "Snapshot",
  scan: "Scan",
  transfer: "Uploading",
  hash: "Hashing",
  seal: "Sealing",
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
defineExpose({ detail, log });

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
  <section
    class="rmm-card q-pa-md"
    v-if="history || runActive(detail)"
    :aria-labelledby="`run-${detail.id}`"
  >
    <div class="run-header">
      <q-icon v-if="!history" name="sync" color="primary" size="22px" />
      <h4 :id="`run-${detail.id}`" class="rmm-card__title">
        {{ history ? "Backup run" : "Active backup" }}
        <span v-if="history">{{ formatDate(detail.created_at) }}</span>
      </h4>
      <span
        v-if="detail.status !== 'running' || !detail.step"
        role="status"
        class="rmm-pill"
        :class="runStatus(detail.status).cls"
        >{{ runStatus(detail.status).label }}</span
      >
      <span
        v-if="detail.step && runActive(detail)"
        role="status"
        class="rmm-pill rmm-pill--info"
        >{{ STEPS[detail.step] ?? detail.step }}</span
      >
      <span v-if="detail.status === 'paused'" class="rmm-muted">{{
        PAUSES[detail.pause_reason] ?? detail.pause_reason
      }}</span>
      <div v-if="canManage && runActive(detail)" class="run-controls">
        <template
          v-if="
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
    </div>
    <p v-if="detail.cancel_requested && runActive(detail)" role="status">
      Cancel requested; the agent stops at its next report.
    </p>
    <p v-if="history && detail.step" class="rmm-muted text-caption q-my-xs">
      Last stage · {{ STEPS[detail.step] ?? detail.step }}
    </p>
    <p v-if="detail.reason" class="q-my-xs">{{ detail.reason }}</p>
    <p v-if="detail.cancelled_by" class="rmm-muted q-my-xs">
      Cancelled by {{ detail.cancelled_by }}.
    </p>
    <p v-if="error" class="text-negative" role="alert">{{ error }}</p>

    <template v-if="runActive(detail)">
      <q-linear-progress
        :value="progress ?? 0"
        :indeterminate="progress === null && detail.status === 'running'"
        rounded
        size="8px"
        class="q-mt-sm"
        :aria-label="
          progress === null
            ? 'Reading backup'
            : `${Math.round(progress * 100)} percent read`
        "
      />
      <div class="run-stats q-mt-sm rmm-num">
        <strong v-if="progress !== null"
          >{{ Math.round(progress * 100) }}%</strong
        >
        <span
          >{{ fmtBytes(counters.bytes_read) }} read
          <template v-if="counters.expected_bytes"
            >of {{ fmtBytes(counters.expected_bytes) }}</template
          ></span
        >
        <div class="rate">
          <span>{{
            counters.rate != null
              ? (counters.rate / 2 ** 20).toFixed(1) + " MiB/s"
              : NO_VALUE
          }}</span>
          <span>ETA {{ durationText(counters.eta) }}</span>
        </div>
      </div>
    </template>
    <BackupRunDetails
      v-if="history"
      :detail="detail"
      :lines="log.lines"
      :cache-limit="cacheLimit"
    />
  </section>
</template>
<style scoped>
.run-header,
.run-controls,
.rate {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.run-header h4 {
  white-space: normal;
}
.run-controls,
.rate {
  margin-left: auto;
}
.rate {
  gap: 16px;
}
@container (max-width:670px) {
  .run-controls {
    margin-left: 0;
    gap: 4px;
  }
  .run-header {
    gap: 6px;
  }
}
.run-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  font-size: var(--rmm-fs-sm);
}
</style>
