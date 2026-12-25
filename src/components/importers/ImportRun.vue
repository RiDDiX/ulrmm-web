<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<!-- One finished import; its report is read from the server when it is opened -->
<template>
  <q-expansion-item v-model="open" dense>
    <template #header>
      <q-item-section>
        <q-item-label>
          <template v-if="title">{{ title }}, </template
          >{{ formatDate(run.finished_at || run.created_at) }}
        </q-item-label>
        <q-item-label caption>
          {{ run.username }} · {{ partNames(run.parts) }} ·
          {{ run.added }} added, {{ run.left_out }} left out
          <template v-if="run.activate">· switched on at once</template>
        </q-item-label>
      </q-item-section>
      <q-item-section side>
        <q-badge :color="state.color" :label="state.label" />
      </q-item-section>
    </template>
    <div class="q-px-md q-pt-xs q-pb-sm">
      <div v-if="error" class="row items-center q-gutter-sm text-caption">
        <span class="text-negative" role="alert">{{ error }}</span>
        <q-btn dense flat no-caps color="primary" label="Retry" @click="load" />
      </div>
      <div v-else-if="!report" class="text-caption rmm-muted" role="status">
        <q-spinner size="1em" class="q-mr-sm" />Loading...
      </div>
      <template v-else>
        <div v-if="report.problem" class="text-caption text-negative q-mb-xs">
          {{ report.problem }}
        </div>
        <div v-if="report.text" class="text-caption">{{ report.text }}</div>
        <q-list
          v-if="report.lists.length"
          dense
          bordered
          separator
          class="q-mt-sm"
        >
          <q-expansion-item
            v-for="g in report.lists"
            :key="g.title"
            dense
            :label="g.title"
            :header-class="g.leftOut ? 'text-warning' : ''"
          >
            <SkippedList :items="g.items" :more="g.total - g.items.length" />
          </q-expansion-item>
        </q-list>
        <q-btn
          v-if="report.rows.length"
          outline
          dense
          no-caps
          class="q-px-sm q-mt-sm"
          color="primary"
          icon="download"
          label="Download report (CSV)"
          @click="exportTableToCSV(report.rows, REPORT_COLUMNS)"
        />
      </template>
    </div>
  </q-expansion-item>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from "vue";
import { useStore } from "vuex";
import SkippedList from "@/components/importers/SkippedList.vue";
import { fetchRun } from "@/api/importers";
import { exportTableToCSV } from "@/utils/csv";
import {
  partNames,
  REPORT_COLUMNS,
  runReport,
  runState,
} from "@/utils/importers";

const props = defineProps({
  sourceId: { type: Number, required: true },
  run: { type: Object, required: true },
  title: { type: String, default: "" },
  opened: Boolean,
});

const store = useStore();
const formatDate = (v) => store.getters.formatDate(v);

const open = ref(props.opened);
const report = shallowRef(null);
const error = ref("");
const state = computed(() => runState(props.run.state));

async function load() {
  error.value = "";
  try {
    report.value = runReport(await fetchRun(props.sourceId, props.run.id));
    error.value = "";
  } catch {
    // opened twice in a row, the other request may have brought it
    if (!report.value) error.value = "The report could not be loaded.";
  }
}

watch(
  open,
  (now) => {
    if (now && !report.value) load();
  },
  { immediate: true },
);
</script>
