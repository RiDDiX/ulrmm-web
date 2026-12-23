<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
defineProps({
  open: Boolean,
  title: { type: String, default: "" },
  // PNG as base64
  shot: { type: String, default: "" },
});
const emit = defineEmits(["close"]);
</script>

<template>
  <q-dialog :model-value="open" @hide="emit('close')">
    <q-card class="q-pa-md" style="max-width: 96vw">
      <div class="row items-center q-mb-sm">
        <strong>{{ title }}</strong>
        <q-space />
        <q-btn
          v-close-popup
          flat
          round
          dense
          icon="close"
          aria-label="Close preview"
        />
      </div>
      <img
        :src="'data:image/png;base64,' + shot"
        alt="Screen of the virtual machine"
        style="max-width: 100%"
      />
    </q-card>
  </q-dialog>
</template>
