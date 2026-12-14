<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { onMounted, ref } from "vue";
import { useQuasar } from "quasar";
import { endpoint } from "@/api/http";
import { serverErrors, stepUpCall } from "@/components/vault/stepUp";
import { notifySuccess } from "@/utils/notify";
import { wholeNumberIn } from "@/utils/validation";

const $q = useQuasar();
const api = endpoint("/imaging/protection");
const saved = ref(null);
const hours = ref(null);
const loadError = ref("");
const fieldError = ref("");
const saving = ref(false);

async function load() {
  loadError.value = "";
  try {
    saved.value = (await api.get("/", { silent: true })).delete_delay_hours;
    hours.value = saved.value;
  } catch (e) {
    loadError.value =
      e?.response?.status === 403
        ? "Your role cannot view the deletion delay."
        : "The deletion delay could not be loaded.";
  }
}

// the server asks for the two-factor code; a cancelled prompt saves nothing
async function save() {
  saving.value = true;
  fieldError.value = "";
  try {
    const reply = await stepUpCall($q, (config) =>
      api.put("/", { delete_delay_hours: hours.value }, config),
    );
    if (!reply) return;
    saved.value = hours.value = reply.delete_delay_hours;
    notifySuccess("Deletion delay saved");
  } catch (e) {
    const { fields, message } = serverErrors(e);
    fieldError.value = String(fields.delete_delay_hours ?? message);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <q-card-section>
    <div class="text-subtitle2 q-mb-xs">Deletion delay</div>
    <div class="delay-hint q-mb-sm">
      A deleted verified point stays restorable for this many hours. Until then
      any user who manages backups can cancel the deletion.
    </div>
    <div v-if="loadError" class="rmm-muted">
      {{ loadError }}
      <q-btn dense flat no-caps label="Retry" @click="load" />
    </div>
    <q-form
      v-else-if="saved !== null"
      class="row items-start q-col-gutter-sm"
      @submit="save"
    >
      <div class="col-auto">
        <q-input
          v-model.number="hours"
          type="number"
          min="1"
          max="720"
          suffix="h"
          outlined
          dense
          label="Deletion delay"
          style="width: 200px"
          :rules="[wholeNumberIn(1, 720)]"
          :error="!!fieldError"
          :error-message="fieldError"
          :disable="saving"
          @update:model-value="fieldError = ''"
        />
      </div>
      <div class="col-auto">
        <q-btn
          outline
          no-caps
          color="primary"
          type="submit"
          label="Save delay"
          :loading="saving"
          :disable="hours === saved"
        />
      </div>
    </q-form>
  </q-card-section>
</template>

<style scoped>
.delay-hint {
  color: var(--rmm-text-muted);
  font-size: var(--rmm-fs-xs);
}
</style>
