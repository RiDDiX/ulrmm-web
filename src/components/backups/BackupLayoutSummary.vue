<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed } from "vue";
import { fmtBytes, NO_VALUE } from "@/utils/format";
import { layoutRows } from "./backups";

const props = defineProps({
  native: { type: Object, required: true },
});

const rows = computed(() => layoutRows(props.native));
</script>

<template>
  <q-markup-table
    flat
    dense
    wrap-cells
    class="rmm-table backup-facts"
    aria-label="Disk layout"
  >
    <thead>
      <tr>
        <th class="text-left">Disk</th>
        <th class="text-right">Partition</th>
        <th class="text-left">Role</th>
        <th class="text-left">File system</th>
        <th class="text-left">Drive letter</th>
        <th class="text-right">Size</th>
        <th class="text-left">In the image</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="`${row.disk}:${row.number}`">
        <td data-label="Disk" class="rmm-mono" style="overflow-wrap: anywhere">
          {{ row.disk }}
          <div v-if="row.system" class="rmm-muted">System disk</div>
        </td>
        <td data-label="Partition" class="text-right rmm-num">
          {{ row.number }}
        </td>
        <td data-label="Role">{{ row.role || NO_VALUE }}</td>
        <td data-label="File system">{{ row.fs || NO_VALUE }}</td>
        <td data-label="Drive letter" class="rmm-mono">
          {{ row.mount || NO_VALUE }}
        </td>
        <td data-label="Size" class="text-right rmm-num">
          {{ row.size ? fmtBytes(row.size) : NO_VALUE }}
        </td>
        <td data-label="In the image">{{ row.imaged ? "Yes" : "No" }}</td>
      </tr>
    </tbody>
  </q-markup-table>
</template>
