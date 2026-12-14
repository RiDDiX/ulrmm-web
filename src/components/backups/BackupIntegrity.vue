<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, onMounted, ref } from "vue";
import { useStore } from "vuex";
import { endpoint } from "@/api/http";
import { fmtBytes, NO_VALUE } from "@/utils/format";
import { scrubCoverage } from "./backups";

const store = useStore();
const formatDate = computed(() => store.getters.formatDate);
const api = endpoint("/imaging");
const status = ref(null);
const loading = ref(false);
const error = ref("");

const when = (value) => (value ? formatDate.value(value) : NO_VALUE);
const coverage = computed(() => {
  const share = status.value ? scrubCoverage(status.value) : null;
  return share === null ? NO_VALUE : `${Math.floor(share * 100)} %`;
});

async function load() {
  loading.value = true;
  try {
    status.value = await api.get("/scrub/", { silent: true });
    error.value = "";
  } catch (e) {
    error.value =
      e?.response?.status === 403
        ? "Your role cannot view the backup integrity."
        : "The backup integrity could not be loaded.";
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section aria-labelledby="backup-integrity">
    <div class="row items-center q-mb-sm">
      <h2 id="backup-integrity" class="rmm-label q-my-none">Block integrity</h2>
      <q-space />
      <q-btn
        flat
        dense
        no-caps
        icon="refresh"
        label="Refresh"
        :loading="loading"
        @click="load"
      />
    </div>
    <p class="rmm-muted">
      Every hour the server reads stored blocks back and checks them, oldest
      check first, so that every block of a kept point is read again within 30
      days.
    </p>
    <div v-if="error && !status" class="q-py-md">
      <div class="rmm-muted q-mb-sm">{{ error }}</div>
      <q-btn
        dense
        no-caps
        outline
        color="primary"
        label="Retry"
        @click="load"
      />
    </div>
    <div v-else-if="!status" class="q-py-md rmm-muted" role="status">
      <q-spinner size="1em" class="q-mr-sm" />Loading...
    </div>
    <template v-else>
      <p v-if="error" class="text-negative" role="alert">{{ error }}</p>
      <q-banner
        v-if="status.behind"
        dense
        rounded
        class="rmm-banner-warning q-mb-sm"
        role="status"
      >
        <template #avatar>
          <q-icon name="warning_amber" color="warning" />
        </template>
        The hourly check cannot read every block within 30 days. Blocks wait
        longer between their checks until the backlog shrinks.
      </q-banner>
      <q-markup-table
        flat
        dense
        bordered
        class="rmm-table backup-integrity"
        aria-label="Block integrity"
      >
        <tbody>
          <tr>
            <th class="text-left">Blocks of kept points</th>
            <td class="text-right rmm-num">
              {{ status.blocks_total.toLocaleString() }}
            </td>
          </tr>
          <tr>
            <th class="text-left">Read back within 30 days</th>
            <td class="text-right rmm-num">
              {{ status.checked_30d.toLocaleString() }} ({{ coverage }})
            </td>
          </tr>
          <tr>
            <th class="text-left">Never read back</th>
            <td class="text-right rmm-num">
              {{ status.never_checked.toLocaleString() }}
            </td>
          </tr>
          <tr>
            <th class="text-left">Retired as damaged</th>
            <td
              class="text-right rmm-num"
              :class="{ 'text-negative': status.corrupt }"
            >
              {{ status.corrupt.toLocaleString() }}
            </td>
          </tr>
          <tr>
            <th class="text-left">Read back in the last 24 hours</th>
            <td class="text-right rmm-num">
              {{ fmtBytes(status.bytes_verified_24h) }}
            </td>
          </tr>
          <tr>
            <th class="text-left">Last completed cycle</th>
            <td class="text-right">
              {{
                status.cycle_completed_at
                  ? formatDate(status.cycle_completed_at)
                  : "Not yet"
              }}
            </td>
          </tr>
          <tr>
            <th class="text-left">Last hourly run</th>
            <td class="text-right">
              {{ when(status.last_run_at) }}
              <template v-if="status.last_run_at">
                · {{ (status.last_run_blocks ?? 0).toLocaleString() }} blocks ·
                {{ fmtBytes(status.last_run_bytes) }}</template
              >
            </td>
          </tr>
          <tr v-if="status.file_sweep">
            <th class="text-left">Last file sweep</th>
            <td class="text-right">
              {{ when(status.file_sweep.at) }} ·
              {{ status.file_sweep.removed.toLocaleString() }} removed ·
              {{ status.file_sweep.unclassified.toLocaleString() }} unknown
              files left alone
            </td>
          </tr>
        </tbody>
      </q-markup-table>
      <p v-if="status.corrupt" class="text-caption rmm-muted q-mt-xs">
        A damaged block is retired: the points that use it are marked failed,
        and the next backup of the device stores the data again.
      </p>
    </template>
  </section>
</template>

<style scoped>
.backup-integrity {
  max-width: 640px;
}
</style>
