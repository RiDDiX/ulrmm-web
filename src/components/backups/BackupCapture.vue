<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
const model = defineModel({ type: Object, required: true });
function rules(text) {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}
</script>

<template>
  <div class="q-gutter-y-md">
    <q-select
      v-model="model.mode"
      outlined
      dense
      emit-value
      map-options
      label="Capture mode"
      :options="[
        { value: 'native', label: 'Existing native method' },
        { value: 'disk', label: 'Bare-metal disk' },
        { value: 'partition', label: 'Partition or volume' },
        { value: 'files', label: 'Files and folders' },
      ]"
    />
    <q-input
      outlined
      dense
      type="number"
      v-model.number="model.cache_mib"
      min="8"
      max="4096"
      label="Encrypted streaming cache (MiB)"
      hint="8-4096 MiB including the block map. Custom limits require an updated agent."
    />
    <template v-if="model.mode !== 'native'">
      <q-input
        v-model="model.source"
        outlined
        dense
        maxlength="1024"
        :label="
          model.mode === 'files'
            ? 'Absolute folder or file path'
            : 'Local disk or volume'
        "
        :hint="
          model.mode === 'disk'
            ? 'Use /dev/sda, /dev/disk2 or a physical drive number.'
            : model.mode === 'partition'
              ? 'Use /dev/vg/data, /dev/disk2s1 or C:\\'
              : 'Examples include /srv/data, /Users or C:\\Data'
        "
      />
      <template v-if="model.mode === 'files'">
        <q-input
          v-for="key in ['include', 'exclude']"
          :key="key"
          outlined
          dense
          type="textarea"
          rows="3"
          :model-value="model[key].join('\n')"
          @change="(v) => (model[key] = rules(v))"
          :label="
            key === 'include'
              ? 'Include paths and globs'
              : 'Exclude paths and globs'
          "
          hint="One rule per line relative to the source. Use docs/** or *.tmp. A mount below the source needs its own backup."
        />
        <q-input
          v-model.number="model.max_size"
          type="number"
          min="0"
          outlined
          dense
          label="Maximum file size (bytes)"
          hint="0 includes all sizes."
        />
      </template>
      <q-select
        v-else
        v-model="model.encryption"
        outlined
        dense
        label="BitLocker / LUKS"
        emit-value
        map-options
        :options="[
          { value: 'logical', label: 'Unlocked logical volume' },
          { value: 'raw_encrypted', label: 'Raw encrypted blocks' },
        ]"
      />
      <div class="text-weight-medium">Windows VSS</div>
      <q-select
        v-model="model.writer_policy"
        outlined
        dense
        label="Degraded writer"
        emit-value
        map-options
        :options="[
          { value: 'strict', label: 'Fail the backup' },
          { value: 'warn_and_continue', label: 'Warn and continue' },
        ]"
      />
      <div v-if="model.mode !== 'files'">
        <q-checkbox
          v-model="model.exclude_paging"
          label="Exclude paging, swap and hibernation files"
        />
        <q-checkbox
          v-model="model.exclude_shadow"
          label="Exclude VSS shadow storage"
        />
      </div>
      <div class="text-weight-medium">Linux snapshots</div>
      <q-input
        v-model.number="model.snapshot_mib"
        type="number"
        min="16"
        outlined
        dense
        label="Classic LVM snapshot or blksnap difference area (MiB)"
      />
      <q-checkbox
        v-model="model.freeze"
        label="Freeze the dedicated filesystem during LVM snapshot creation"
      />
      <div class="text-caption">
        Set application scripts and timeouts in the policy’s pre-snapshot and
        post-snapshot hooks. The agent runs the post hook on errors too.
      </div>
    </template>
  </div>
</template>
