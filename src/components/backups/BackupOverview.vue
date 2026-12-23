<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, ref } from "vue";
import { useStore } from "vuex";
import { durationText, fmtBytes, relativeTime, NO_VALUE } from "@/utils/format";
import { pointTime, restoreTestState, scheduleSummary } from "./backups";
import { activeJob } from "./recovery";
import HelpTip from "@/components/ui/HelpTip.vue";

const props = defineProps({
  info: { type: Object, required: true },
  summary: { type: Object, required: true },
  verification: Object,
  tracking: String,
  busy: Boolean,
  loading: Boolean,
  dirty: Boolean,
  writable: Boolean,
  error: Boolean,
});
const emit = defineEmits([
  "queue",
  "restore",
  "settings",
  "verify",
  "refresh",
  "tests",
]);
const store = useStore();
const formatDate = computed(() => store.getters.formatDate);
const latest = computed(() => props.summary.latest);
const when = computed(() => latest.value && pointTime(latest.value));
const storage = computed(() => latest.value?.storage_v2);
const showTime = ref(false);
const health = computed(() =>
  props.verification?.warning && latest.value
    ? { label: "Warning", color: "warning", icon: "warning_amber" }
    : props.summary.health,
);

const next = computed(() => {
  const { config, effective } = props.info;
  if (config.next_run) return formatDate.value(config.next_run);
  const fields = effective?.fields;
  if (
    fields?.schedule?.value?.kind === "none" &&
    fields?.schedule_events?.value?.length
  )
    return "On event";
  return fields?.schedule
    ? scheduleSummary(fields.schedule.value)
    : "Not scheduled";
});
// the test names its own point: a newer one is not shown as tested
const restoreTest = computed(() => {
  const { restore_tests: tests, restore_test_running: running } = props.info;
  if (running) return "running";
  const test = tests?.[0];
  const state = restoreTestState(
    test,
    props.info.effective?.fields?.restore_test_days?.value,
  );
  if (!state) return "";
  return test
    ? `${state.label}, point of ${formatDate.value(test.point_at)}`
    : state.label;
});
const check = computed(() => {
  if (!latest.value) return { label: "Pending", color: "neutral" };
  if (props.verification?.warning)
    return { label: "Warning", color: "warning" };
  if (props.verification?.boot === "boot_verified")
    return { label: "Boot verified", color: "positive" };
  if (
    props.verification?.boot &&
    activeJob({ status: props.verification.boot })
  )
    return { label: "Boot pending", color: "neutral" };
  if (storage.value?.mode === "zk")
    return { label: "Key required", color: "neutral" };
  return { label: "Blocks verified", color: "positive" };
});
const evidenceLabel = computed(() =>
  props.verification?.preview
    ? "Preview QEMU boot screenshot"
    : "View scrub and QEMU boot results",
);
</script>

<template>
  <header class="backup-hero">
    <div class="summary-left">
      <div class="summary-line">
        <h3 class="health" :class="'text-' + health.color">
          <q-icon :name="health.icon" size="26px" aria-hidden="true" />
          {{ health.label }}
        </h3>
        <span class="next-run rmm-muted"
          ><q-icon name="schedule" size="16px" /> Next run
          <strong>{{ next }}</strong></span
        >
      </div>
      <div class="summary-line">
        <span class="tag"
          ><q-icon name="assignment" />{{
            info.policy?.name || "No assigned policy"
          }}</span
        >
        <span v-if="storage" class="tag">
          <q-icon name="lock" />{{
            storage.mode === "zk" ? "Zero-knowledge" : "AES-256-GCM Escrow"
          }}
          <q-tooltip>Encryption of the latest recovery point</q-tooltip>
        </span>
        <span v-if="tracking || summary.tracking" class="tag"
          ><q-icon name="difference" />{{ tracking || summary.tracking }}</span
        >
        <span v-if="dirty" class="rmm-pill rmm-pill--warning"
          >Unsaved changes</span
        >
      </div>
    </div>
    <div class="summary-line actions">
      <q-btn
        v-if="info.can_manage && info.capability.supported"
        no-caps
        unelevated
        color="primary"
        icon="backup"
        label="Backup now"
        :disable="!writable || busy || dirty"
        @click="emit('queue')"
      />
      <q-btn
        v-if="info.can_restore || store.state.is_superuser"
        no-caps
        outline
        color="primary"
        icon="restore"
        label="Restore"
        :disable="!latest || busy || error"
        @click="emit('restore', latest)"
      >
        <q-tooltip>{{
          store.state.is_superuser
            ? "Browse files or restore the latest point"
            : "Restore the latest point"
        }}</q-tooltip>
      </q-btn>
      <q-btn
        no-caps
        flat
        icon="tune"
        label="Settings"
        @click="emit('settings')"
      />
      <q-btn
        round
        dense
        flat
        icon="refresh"
        aria-label="Refresh backups"
        :loading="loading"
        :disable="busy"
        @click="emit('refresh')"
      />
    </div>
  </header>
  <div class="metrics rmm-num">
    <section class="rmm-card metric">
      <h4 class="rmm-label"><q-icon name="history" />Last backup</h4>
      <time
        v-if="when"
        class="value"
        :datetime="when"
        tabindex="0"
        :aria-label="formatDate(when)"
        @focus="showTime = true"
        @blur="showTime = false"
        @keydown.esc="showTime = false"
        >{{ relativeTime(when) }}
        <q-tooltip v-model="showTime">{{ formatDate(when) }}</q-tooltip>
      </time>
      <strong v-else class="value">Never</strong>
      <span class="caption">{{
        summary.duration > 0
          ? "Duration " + durationText(summary.duration)
          : when
            ? formatDate(when)
            : "No verified backup"
      }}</span>
    </section>
    <section class="rmm-card metric">
      <h4 class="rmm-label"><q-icon name="layers" />Recovery points</h4>
      <div class="summary-line">
        <strong class="value">{{ summary.count.toLocaleString() }}</strong>
        <span v-if="summary.locked" class="tag locked"
          ><q-icon name="lock" />{{ summary.locked }} locked</span
        >
      </div>
      <span class="caption" v-if="summary.count > 1"
        >{{ relativeTime(pointTime(summary.oldest)) }} to
        {{ relativeTime(when) }}</span
      >
      <span v-else class="caption">{{
        when ? formatDate(when) : "No snapshots yet"
      }}</span>
    </section>
    <section class="rmm-card metric">
      <h4 class="rmm-label">
        <q-icon name="storage" /><span
          >Storage<span class="wide"> &amp; efficiency</span></span
        >
        <HelpTip
          text="Logical size divided by stored size for the latest recovery point. Shared blocks count toward the point’s stored size."
        />
      </h4>
      <div class="summary-line">
        <strong class="value">{{ fmtBytes(latest?.size) }}</strong>
        <span v-if="summary.ratio" class="tag ratio"
          >{{ summary.ratio }}:1</span
        >
      </div>
      <span class="caption">{{
        latest
          ? "Stored · " + fmtBytes(latest.raw_size) + " logical"
          : "No data stored"
      }}</span>
    </section>
    <section class="rmm-card metric">
      <h4 class="rmm-label">
        <q-icon name="fact_check" /><span
          >Verification<span class="wide"> health</span></span
        >
      </h4>
      <div class="summary-line">
        <span class="rmm-pill" :class="'rmm-pill--' + check.color">{{
          check.label
        }}</span>
        <q-btn
          v-if="latest && verification && store.state.is_superuser"
          dense
          flat
          round
          size="sm"
          color="primary"
          :icon="verification.preview ? 'image' : 'open_in_new'"
          :aria-label="evidenceLabel"
          @click="emit('verify', latest)"
        >
          <q-tooltip>{{ evidenceLabel }}</q-tooltip>
        </q-btn>
      </div>
      <span v-if="verification" class="caption"
        >Scrub {{ verification.scrub?.replaceAll("_", " ") || "pending" }}
        {{
          verification.scrubAt ? "· " + relativeTime(verification.scrubAt) : ""
        }}</span
      >
      <button
        v-else-if="latest && store.state.is_superuser"
        type="button"
        class="rmm-link caption"
        @click="emit('verify', latest)"
      >
        View scrub &amp; boot results
      </button>
      <span v-else class="caption">{{
        latest ? relativeTime(latest.verified_at) : NO_VALUE
      }}</span>
      <button
        v-if="restoreTest"
        type="button"
        class="rmm-link caption"
        @click="emit('tests')"
      >
        Restore test: {{ restoreTest }}
      </button>
    </section>
  </div>
</template>

<style scoped>
.backup-hero,
.summary-line,
.health,
.next-run,
.tag,
.metric h4 {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.backup-hero {
  background: var(--rmm-hero-bg);
  padding: 20px;
  gap: 16px;
  border: 1px solid var(--rmm-border);
  border-radius: var(--rmm-radius-lg);
  box-shadow: var(--rmm-shadow);
}
.summary-left {
  flex: 1 1 400px;
  min-width: 0;
  display: grid;
  gap: 10px;
}
.health,
.value {
  font-size: var(--rmm-fs-xl);
  font-weight: 650;
  line-height: 1.3;
  margin: 0;
}
.health {
  margin-right: 12px;
}
.next-run,
.caption {
  font-size: var(--rmm-fs-sm);
}
.next-run strong {
  color: var(--rmm-text);
}
.tag {
  display: inline-flex;
  background: var(--rmm-surface);
  color: var(--rmm-text-muted);
  font-size: var(--rmm-fs-xs);
  font-weight: 500;
  border: 1px solid var(--rmm-border);
  border-radius: var(--rmm-radius-sm);
  padding: 3px 8px;
  gap: 5px;
  max-width: 100%;
}
.tag .q-icon {
  font-size: 15px;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
}
.metric {
  padding: 16px;
  display: grid;
  grid-template-rows: auto 1fr auto;
  align-items: center;
  gap: 8px;
}
.metric h4 {
  margin: 0;
}
.metric h4 > .q-icon {
  color: var(--rmm-accent-text);
  font-size: 18px;
}
.locked,
.ratio {
  background: var(--rmm-accent-soft);
  color: var(--rmm-accent-text);
  border: 0;
  font-weight: 600;
}
.caption:not(button) {
  color: var(--rmm-text-muted);
}
button.caption {
  background: none;
  padding: 0;
  border: 0;
  text-align: left;
  justify-self: start;
}
@container (max-width: 930px) {
  .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
}
@container (max-width: 520px) {
  .backup-hero,
  .metric {
    padding: 12px;
  }
  .summary-left {
    flex-basis: 100%;
  }
  .actions {
    gap: 4px;
    flex: 1 1 auto;
    justify-content: space-between;
  }
  .actions :deep(.q-icon.on-left) {
    display: none;
  }
  .actions .q-btn {
    font-size: var(--rmm-fs-sm);
    padding: 4px 6px;
    min-height: 36px;
  }
  .metrics {
    gap: 8px;
  }
  .health,
  .value {
    font-size: var(--rmm-fs-lg);
  }
  .metric .summary-line {
    gap: 4px;
  }
  .metric h4 {
    gap: 4px;
  }
  .metric .wide,
  .metric h4 > .q-icon {
    display: none;
  }
}
@container (max-width: 315px) {
  .metrics {
    grid-template-columns: 1fr;
  }
}
</style>
