<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, ref } from "vue";
import { useQuasar } from "quasar";
import { useStore } from "vuex";
import { endpoint } from "@/api/http";
import { serverErrors, stepUpCall } from "@/components/vault/stepUp";
import { durationText, NO_VALUE } from "@/utils/format";
import { notifyError } from "@/utils/notify";
import BackupScreenshot from "./BackupScreenshot.vue";
import { restoreTestState, restoreTestText } from "./backups";

const props = defineProps({
  agentId: { type: String, required: true },
  // newest first
  tests: { type: Array, default: () => [] },
  running: Boolean,
  days: { type: Number, default: 0 },
  canRestore: Boolean,
});
const $q = useQuasar();
const store = useStore();
const formatDate = computed(() => store.getters.formatDate);
const api = endpoint("/imaging/agents");
const busy = ref("");
const shown = ref(null);

async function view(test) {
  busy.value = test.id;
  try {
    const answer = await stepUpCall($q, (config) =>
      api.post(
        `/${props.agentId}/restore-tests/${test.id}/screenshot/`,
        {},
        config,
      ),
    );
    if (answer) shown.value = { test, shot: answer.screenshot };
  } catch (e) {
    notifyError(serverErrors(e).message);
  } finally {
    busy.value = "";
  }
}
</script>

<template>
  <section class="rmm-card q-pa-md">
    <h4 class="rmm-card__title q-mb-sm">Restore tests</h4>
    <p v-if="running" role="status">
      <q-spinner size="1em" aria-hidden="true" /> A restore test of this device
      is running.
    </p>
    <p v-else-if="!tests.length">
      {{
        days > 0
          ? "Not tested yet. The server tests one device at a time."
          : "Off. Set the days under Restore test in the policy or on this device."
      }}
    </p>
    <template v-if="tests.length">
      <q-markup-table
        flat
        dense
        wrap-cells
        class="rmm-table backup-facts q-mt-sm"
        aria-label="Restore tests"
      >
        <thead>
          <tr>
            <th class="text-left">Tested</th>
            <th class="text-left">Backup point</th>
            <th class="text-left">Result</th>
            <th class="text-left">Details</th>
            <th class="text-left">Duration</th>
            <th class="text-left">Screenshot</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="test in tests" :key="test.id">
            <td data-label="Tested">{{ formatDate(test.finished_at) }}</td>
            <td data-label="Backup point">{{ formatDate(test.point_at) }}</td>
            <td data-label="Result">
              <span>
                <span class="rmm-pill" :class="restoreTestState(test).cls">{{
                  restoreTestState(test).label
                }}</span>
              </span>
            </td>
            <td data-label="Details">{{ restoreTestText(test) }}</td>
            <td data-label="Duration">
              {{ durationText(test.duration_seconds) }}
            </td>
            <td data-label="Screenshot">
              <span v-if="test.has_screenshot && canRestore">
                <q-btn
                  flat
                  dense
                  no-caps
                  color="primary"
                  label="View screenshot"
                  :aria-label="`View the screenshot of ${formatDate(test.finished_at)}`"
                  :loading="busy === test.id"
                  :disable="!!busy"
                  @click="view(test)"
                />
              </span>
              <span v-else class="rmm-muted">{{ NO_VALUE }}</span>
            </td>
          </tr>
        </tbody>
      </q-markup-table>
      <p class="text-caption rmm-muted q-mt-sm q-mb-none">
        A passed test shows that the system starts. It does not show that its
        applications work.
      </p>
    </template>
    <BackupScreenshot
      :open="!!shown"
      :title="
        shown ? `Restore test · ${formatDate(shown.test.finished_at)}` : ''
      "
      :shot="shown?.shot"
      @close="shown = null"
    />
  </section>
</template>
