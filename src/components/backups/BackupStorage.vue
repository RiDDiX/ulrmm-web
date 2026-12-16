<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, ref } from "vue";
import { useStore } from "vuex";
import { useQuasar } from "quasar";
import { endpoint } from "@/api/http";
import { serverErrors, stepUpCall } from "@/components/vault/stepUp";
import { notifySuccess } from "@/utils/notify";
import { storageOptions, protectionBody, fieldErrors } from "./backups";
import BackupLimits from "./BackupLimits.vue";
import BackupCapture from "./BackupCapture.vue";

const emit = defineEmits(["session"]);
const props = defineProps({
  kind: { type: String, required: true },
  row: { type: Object, required: true },
  // the open session the parent knows of: until and time left
  unlocked: { type: String, default: "" },
});
const $q = useQuasar();
const store = useStore();
const api = endpoint("/imaging");
const point = computed(() => props.kind === "point");
const path = computed(() => `/protection/${props.kind}/${props.row.id}/`);
const show = ref(false),
  busy = ref(false),
  problem = ref("");
const saved = ref(null),
  options = ref(storageOptions()),
  accept = ref(false),
  rotate = ref(false);
const password = ref(""),
  file = ref(null),
  ttl = ref(300),
  expires = ref("");
const creating = computed(
  () => rotate.value || saved.value?.options.mode !== options.value.mode,
);
const session = computed(
  () =>
    saved.value?.key && saved.value.options.mode === "zk" && !creating.value,
);
function clearSecret() {
  password.value = "";
  file.value = null;
}
async function secret() {
  if (!file.value) return password.value;
  if (file.value.size < 16 || file.value.size > 6000)
    throw new Error("Select a key file of 16 to 6,000 bytes.");
  const bytes = new Uint8Array(await file.value.arrayBuffer());
  try {
    return "file:" + btoa(String.fromCharCode(...bytes));
  } finally {
    bytes.fill(0);
  }
}
async function perform(fn) {
  busy.value = true;
  problem.value = "";
  try {
    await fn();
  } catch (e) {
    problem.value = e.response
      ? fieldErrors(serverErrors(e)).join(" ")
      : e.message;
  } finally {
    busy.value = false;
    clearSecret();
  }
}
function open() {
  accept.value = rotate.value = false;
  expires.value = "";
  saved.value = null;
  show.value = true;
  perform(async () => {
    const value = point.value
      ? { key: props.row.key, options: props.row.storage_v2 }
      : await api.get(path.value, { silent: true });
    saved.value = value;
    options.value = storageOptions(value.options);
  });
}
function save() {
  perform(async () => {
    const body = protectionBody(
      options.value,
      saved.value.options.mode,
      rotate.value,
      accept.value,
      options.value.mode === "zk" && creating.value ? await secret() : null,
    );
    const value = await stepUpCall($q, (config) =>
      api.put(path.value, body, config),
    );
    if (!value) return;
    saved.value = value;
    rotate.value = accept.value = false;
    expires.value = "";
    notifySuccess("Backup protection saved");
    if (options.value.mode !== "zk") show.value = false;
  });
}
function sessionAction(action) {
  perform(async () => {
    const body =
      action === "unlock" ? { ttl: ttl.value, passphrase: await secret() } : {};
    const response = await stepUpCall($q, (config) =>
      api.post(`/keys/${saved.value.key}/${action}/`, body, config),
    );
    if (response === null) return;
    emit("session", response?.expires_at || "");
    expires.value = response?.expires_at
      ? store.getters.formatDate(response.expires_at)
      : "";
    notifySuccess(
      action === "unlock" ? "Backup key unlocked" : "Backup key locked",
    );
  });
}
</script>

<template>
  <q-btn
    v-if="store.state.is_superuser"
    dense
    flat
    no-caps
    icon="enhanced_encryption"
    :label="point ? 'Backup key' : 'Storage protection'"
    @click="open"
  />
  <q-dialog v-model="show" :persistent="busy" @hide="clearSecret">
    <q-card style="width: 620px; max-width: 95vw">
      <q-card-section class="row items-center"
        ><h4 class="rmm-label q-my-none">
          {{ point ? "Backup key" : "Storage protection" }} ·
          {{ row.name || row.id }}
        </h4>
        <q-space /><q-btn
          flat
          round
          dense
          icon="close"
          aria-label="Close"
          :disable="busy"
          v-close-popup
      /></q-card-section>
      <q-card-section v-if="saved" class="q-gutter-y-md">
        <template v-if="!point">
          <p v-if="!saved.key">
            Saving enables encrypted storage for future backups. Devices need a
            storage v2 agent. Existing points keep their original keys and
            retention.
          </p>
          <q-select
            v-model="options.mode"
            outlined
            dense
            emit-value
            map-options
            :options="[
              { value: 'escrow', label: 'Central escrow' },
              { value: 'zk', label: 'Zero knowledge' },
            ]"
            label="Encryption key"
            @update:model-value="clearSecret"
          />
          <q-checkbox
            v-if="saved.key && saved.options.mode === options.mode"
            v-model="rotate"
            label="Rotate the key for future backups"
          />
          <q-select
            v-model="options.dedup_scope"
            outlined
            dense
            label="Deduplication scope"
            :options="['device', 'site', 'tenant', 'global']"
            @update:model-value="accept = false"
          />
          <q-banner
            v-if="options.dedup_scope === 'global'"
            class="bg-warning text-black"
            role="alert"
          >
            Global deduplication can reveal identical content across tenants
            sharing this key. Only enable it for mutually trusted tenants.
            <q-checkbox
              v-model="accept"
              label="Allow cross-tenant deduplication"
            />
          </q-banner>
          <q-select
            v-model="options.sync_mode"
            outlined
            dense
            label="Durability"
            emit-value
            map-options
            :options="[
              { value: 'checkpoint_batch', label: 'Checkpoint batch' },
              { value: 'per_chunk', label: 'Per chunk' },
            ]"
          />
          <div class="row q-col-gutter-sm">
            <q-select
              class="col"
              v-model="options.lock_mode"
              outlined
              dense
              label="Retention lock"
              :options="['governance', 'compliance']"
            />
            <q-input
              class="col"
              v-model.number="options.lock_days"
              type="number"
              outlined
              dense
              label="Retention (days)"
              :min="options.lock_mode === 'compliance' ? 1 : 0"
              max="36500"
            />
          </div>
          <p v-if="options.lock_mode === 'compliance'" role="alert">
            Nobody can shorten the retention period of a sealed compliance
            point.
          </p>
          <q-expansion-item
            dense
            label="Snapshot and capture"
            :default-opened="options.capture.mode !== 'native'"
          >
            <BackupCapture v-model="options.capture" class="q-mt-sm" />
          </q-expansion-item>
          <q-expansion-item dense label="Resource limits"
            ><BackupLimits v-model="options" class="q-mt-sm"
          /></q-expansion-item>
        </template>
        <template v-if="options.mode === 'zk'">
          <p>
            Keep the original passphrase or key file safe. A lost key cannot be
            recovered. An unlock permits the server to process this key for a
            limited time. Another unlock replaces an open session.
          </p>
          <q-input
            outlined
            dense
            type="password"
            autocomplete="new-password"
            maxlength="8192"
            v-model="password"
            :disable="!!file"
            label="Passphrase (16 characters minimum)"
          />
          <q-file
            outlined
            dense
            clearable
            v-model="file"
            :disable="!!password"
            label="Or select a key file (16-6,000 bytes)"
          />
          <template v-if="session">
            <div class="rmm-muted" style="overflow-wrap: anywhere">
              Key {{ saved.key }}
            </div>
            <q-input
              outlined
              dense
              type="number"
              min="1"
              max="900"
              v-model.number="ttl"
              label="Unlock duration (seconds, up to 900)"
            />
            <div v-if="unlocked" role="status">
              Unlocked until {{ unlocked }}
            </div>
            <div v-else-if="expires" role="status">
              Last unlock expires {{ expires }}
            </div>
            <q-btn
              flat
              no-caps
              :label="unlocked ? 'Extend unlock' : 'Unlock'"
              :disable="busy || !(password || file)"
              @click="sessionAction('unlock')"
            />
            <q-btn
              flat
              no-caps
              label="Lock now"
              :disable="busy"
              @click="sessionAction('lock')"
            />
          </template>
        </template>
      </q-card-section>
      <q-card-section v-if="problem" role="alert" class="text-negative">{{
        problem
      }}</q-card-section>
      <q-card-actions align="right">
        <q-btn flat no-caps label="Close" :disable="busy" v-close-popup />
        <q-btn
          v-if="saved && !point"
          unelevated
          no-caps
          color="primary"
          :label="saved.key ? 'Save protection' : 'Enable encrypted storage'"
          :disable="options.dedup_scope === 'global' && !accept"
          :loading="busy"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
