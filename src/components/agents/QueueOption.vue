<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <div class="q-gutter-y-sm">
    <div class="row items-center no-wrap">
      <q-toggle v-model="queue" :label="label" dense />
      <HelpTip
        class="q-ml-xs"
        text="Runs once. If the device is not online before it expires, it does not run."
      />
    </div>
    <rmm-select
      v-if="queue"
      v-model="minutes"
      :options="EXPIRY_OPTIONS"
      label="Expires after"
      style="max-width: 220px"
      mapOptions
    />
  </div>
</template>

<script setup lang="ts">
import HelpTip from "@/components/ui/HelpTip.vue";
import RmmSelect from "@/components/ui/RmmSelect.vue";
import { DEFAULT_EXPIRY, EXPIRY_OPTIONS } from "@/utils/pendingActions";

withDefaults(defineProps<{ label?: string }>(), {
  label: "Run when the device is online",
});
const queue = defineModel<boolean>("queue", { required: true });
const minutes = defineModel<number>("minutes", { default: DEFAULT_EXPIRY });
</script>
