<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import BackupRanges from "./BackupRanges.vue";
const model = defineModel({ type: Object, required: true });
</script>

<template>
  <div class="q-gutter-y-sm">
    <div class="row q-col-gutter-sm">
      <q-input
        class="col"
        v-model.number="model.upload_mib"
        outlined
        dense
        type="number"
        min="0"
        max="1024"
        label="Upload limit (MiB/s)"
        hint="0 for unlimited"
      />
      <q-input
        class="col"
        v-model.number="model.cpu_percent"
        outlined
        dense
        type="number"
        min="1"
        max="100"
        label="CPU limit (%)"
        hint="Hashing and encoding"
      />
      <q-select
        class="col"
        v-model="model.priority"
        outlined
        dense
        :options="['normal', 'background']"
        label="CPU and I/O priority"
      />
    </div>
    <q-input
      outlined
      dense
      type="number"
      min="0"
      max="10000000"
      label="Default bandwidth (kbps)"
      hint="0 for unlimited. The lowest active limit applies."
      v-model.number="model.throttle.default_kbps"
    />
    <BackupRanges
      v-model="model.throttle.rules"
      kbps
      :max="16"
      label="Bandwidth windows"
    />
  </div>
</template>
