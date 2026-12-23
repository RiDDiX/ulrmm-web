<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <q-item v-close-popup clickable class="text-negative" :disable="isDone(row)">
    <q-item-section side>
      <q-icon name="fas fa-trash-alt" size="xs" color="negative" />
    </q-item-section>
    <q-item-section>
      <q-item-label>{{
        row.status === "sent" ? "Stop waiting" : "Cancel action"
      }}</q-item-label>
      <q-item-label caption>{{ caption }}</q-item-label>
    </q-item-section>
  </q-item>
</template>

<script setup>
import { computed } from "vue";
import { isDone } from "@/utils/pendingActions";

const props = defineProps({ row: { type: Object, required: true } });

const CAPTIONS = {
  completed: "Already ran",
  sent: "Already sent to the device; does not stop it there",
  expired: "Expired",
  failed: "Did not run",
  unknown: "Already sent, no result",
};

const caption = computed(() => {
  if (CAPTIONS[props.row.status]) return CAPTIONS[props.row.status];
  if (props.row.action_type === "schedreboot")
    return "Deletes the scheduled reboot on the device";
  return "Removes it from the queue";
});
</script>
