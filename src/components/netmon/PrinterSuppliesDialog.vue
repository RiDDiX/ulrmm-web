<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <q-dialog
    ref="dialogRef"
    aria-labelledby="supplies-title"
    @hide="onDialogHide"
  >
    <q-card class="q-dialog-plugin rmm-dialog--md">
      <DialogHeader
        title-id="supplies-title"
        :title="`Supplies of ${device.name}`"
        subtitle="Read over SNMP (Printer MIB), one reading per day is kept"
      >
        <template #actions>
          <q-btn
            dense
            flat
            icon="refresh"
            aria-label="Reload supplies"
            :loading="loading"
            @click="load"
          >
            <q-tooltip>Load the levels and history again</q-tooltip>
          </q-btn>
        </template>
      </DialogHeader>
      <q-card-section class="scroll" style="max-height: 72vh">
        <div v-if="error" class="column flex-center q-gutter-sm q-py-md">
          <q-icon name="error_outline" color="negative" size="24px" />
          <div>{{ error }}</div>
          <q-btn outline dense color="primary" label="Retry" @click="load" />
        </div>
        <div v-else-if="!data" class="flex flex-center q-pa-lg">
          <q-spinner size="28px" color="primary" />
        </div>
        <template v-else>
          <div class="rmm-kv q-mb-md">
            <span>Model</span>
            <span>{{ printer?.model || NO_VALUE }}</span>
            <span>Serial number</span>
            <span class="rmm-mono">{{ printer?.serial || NO_VALUE }}</span>
            <span>Status</span>
            <span>{{
              PRINTER_STATUS[printer?.status] || printer?.status || NO_VALUE
            }}</span>
            <template v-if="errors.length">
              <span>Errors</span>
              <span class="supply__line supply__line--wrap">
                <span
                  v-for="(e, i) in errors"
                  :key="i"
                  class="rmm-pill"
                  :class="e.cls"
                  >{{ e.label }}</span
                >
              </span>
            </template>
            <span>Pages printed</span>
            <span class="rmm-num">{{
              printer?.pages != null ? printer.pages.toLocaleString() : NO_VALUE
            }}</span>
            <span>Pages per day</span>
            <span class="rmm-num">{{ perDay }}</span>
          </div>
          <EmptyState
            v-if="!rows.length"
            icon="invert_colors"
            title="No supplies reported"
            text="The printer did not list toner, ink or other supplies over SNMP."
          />
          <div v-for="s in rows" :key="s.key" class="supply">
            <span
              class="supply__swatch"
              :class="{ 'supply__swatch--none': !swatch(s) }"
              :style="swatch(s) ? { background: swatch(s) } : null"
              aria-hidden="true"
            />
            <div class="supply__main">
              <div class="supply__line">
                <span class="text-weight-medium ellipsis">{{
                  s.name || "Supply"
                }}</span>
                <span v-if="typeText(s)" class="rmm-muted">{{
                  typeText(s)
                }}</span>
                <span v-if="s.low" class="rmm-pill rmm-pill--negative"
                  >Low</span
                >
              </div>
              <div class="supply__line">
                <q-linear-progress
                  v-if="typeof s.percent === 'number'"
                  rounded
                  size="8px"
                  class="supply__bar"
                  :value="s.percent / 100"
                  :color="s.low ? 'negative' : 'primary'"
                  :aria-label="`${s.name || 'Supply'} ${supplyLevel(s)}`"
                />
                <span class="rmm-num">{{ supplyLevel(s) }}</span>
              </div>
              <div class="rmm-muted text-caption">
                {{ forecast(s)
                }}<template v-if="s.replaced">
                  · Replaced {{ s.replaced }}</template
                >
              </div>
            </div>
            <svg
              v-if="s.spark"
              class="supply__spark"
              width="120"
              height="28"
              viewBox="0 0 120 28"
              role="img"
              :aria-label="`${s.name || 'Supply'}, level over the last 90 days`"
            >
              <title>Level over the last 90 days</title>
              <path
                :d="s.spark"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
            </svg>
          </div>
        </template>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useDialogPluginComponent } from "quasar";
import DialogHeader from "@/components/ui/DialogHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import { fetchSupplies } from "@/api/netmon";
import {
  PRINTER_STATUS,
  printerErrors,
  sparkPath,
  supplyColor,
  supplyLevel,
  supplyRows,
} from "@/components/netmon/netmon";
import { NO_VALUE, capitalize } from "@/utils/format";

const props = defineProps({ device: { type: Object, required: true } });
defineEmits(Array.from(useDialogPluginComponent.emits));
const { dialogRef, onDialogHide } = useDialogPluginComponent();

const data = ref(null);
const loading = ref(false);
const error = ref("");

const printer = computed(() => data.value?.printer ?? null);
const errors = computed(() => printerErrors(printer.value?.errors));
const rows = computed(() =>
  supplyRows(data.value).map((s) => ({
    ...s,
    spark: sparkPath(s.history, 120, 28),
  })),
);
const perDay = computed(() => {
  const n = data.value?.pages_per_day;
  return typeof n === "number"
    ? n.toLocaleString(undefined, { maximumFractionDigits: 1 })
    : NO_VALUE;
});

const swatch = (s) => supplyColor(s.color, s.name);
const typeText = (s) =>
  s.type && s.type !== "other" ? capitalize(s.type) : "";

// a receptacle fills up, the rest runs empty
function forecast(s) {
  if (s.days_left == null) return "No forecast yet";
  const days = s.days_left === 1 ? "1 day" : `${s.days_left} days`;
  return `${s.class === "receptacle" ? "Full" : "Empty"} in about ${days}`;
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    data.value = await fetchSupplies(props.device.id);
  } catch {
    error.value = "The supplies could not be loaded.";
  }
  loading.value = false;
}

onMounted(load);
</script>

<style scoped>
.supply {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-top: 1px solid var(--rmm-border);
}

.supply__main {
  flex: 1;
  min-width: 0;
}

.supply__line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.supply__line--wrap {
  flex-wrap: wrap;
  gap: 4px;
}

.supply__swatch {
  flex: none;
  width: 16px;
  height: 16px;
  border: 1px solid var(--rmm-border-strong);
  border-radius: 50%;
}

.supply__swatch--none {
  background: repeating-linear-gradient(
    45deg,
    var(--rmm-bar-track) 0 3px,
    var(--rmm-surface) 3px 6px
  );
}

.supply__bar {
  flex: 1;
  max-width: 220px;
}

.supply__bar :deep(.q-linear-progress__track) {
  background: var(--rmm-border-strong) !important;
  opacity: 1;
}

.supply__spark {
  flex: none;
  color: var(--rmm-accent);
}
</style>
