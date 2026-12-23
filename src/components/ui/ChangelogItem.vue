<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <template v-for="(p, i) in changelogParts(text)" :key="i">
    <a
      v-if="p.tag === 'a'"
      :href="p.href"
      target="_blank"
      rel="noopener noreferrer"
      class="text-primary"
      >{{ p.text }}</a
    >
    <component :is="p.tag" v-else-if="p.tag">{{ p.text }}</component>
    <template v-else>{{ p.text }}</template>
  </template>
</template>

<script setup>
import { changelogParts } from "@/utils/changelog";

defineProps({ text: { type: String, required: true } });
</script>
