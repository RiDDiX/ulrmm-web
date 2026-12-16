<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <q-btn
    class="remote-control"
    :flat="compact"
    :dense="compact"
    :unelevated="!compact"
    no-caps
    no-wrap
    color="primary"
    icon="desktop_windows"
    :label="compact ? undefined : 'Remote Control'"
    :aria-label="compact ? menuLabel : 'Remote Control'"
    aria-haspopup="menu"
    :aria-expanded="open"
    @keydown.down.prevent="open = true"
  >
    <q-icon name="expand_more" size="16px" aria-hidden="true" />
    <q-tooltip v-if="!open">{{
      compact ? menuLabel : "Choose a remote connection"
    }}</q-tooltip>
    <q-menu
      ref="menu"
      v-model="open"
      role="menu"
      :aria-label="menuLabel"
      :anchor="`bottom ${align}`"
      :self="`top ${align}`"
      style="width: min(302px, 90vw)"
      :offset="[0, 6]"
      max-height="70vh"
      class="q-pa-xs"
      @keydown="onMenuKeydown"
    >
      <q-item
        v-for="(method, index) in methods"
        :key="method.label"
        v-close-popup
        role="menuitem"
        clickable
        :autofocus="index === 0"
        class="remote-method"
        @click="method.run"
      >
        <q-item-section side
          ><q-icon :name="method.icon" size="20px"
        /></q-item-section>
        <q-item-section>
          <q-item-label class="text-weight-medium">{{
            method.label
          }}</q-item-label>
          <q-item-label caption>{{ method.caption }}</q-item-label>
        </q-item-section>
      </q-item>
    </q-menu>
  </q-btn>
  <div class="remote-tools">
    <q-btn
      :flat="compact"
      :dense="compact"
      :outline="!compact"
      no-caps
      :icon="REMOTE_TOOLS.icon"
      :label="compact ? undefined : REMOTE_TOOLS.label"
      :aria-label="
        compact ? `Remote Tools for ${deviceName(agent)}` : REMOTE_TOOLS.label
      "
      :disable="offline"
      @click="runRemoteBackground(agent.agent_id, agent.plat)"
    />
    <q-tooltip>{{
      offline
        ? `Needs the agent online, last seen ${relativeTime(agent.last_seen)}`
        : remoteToolsHint(agent.plat)
    }}</q-tooltip>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useQuasar } from "quasar";
import { runRemoteBackground, runTakeControl } from "@/api/agents";
import { fetchAgentRustDesk } from "@/api/rustdesk";
import { SILENT_REQUEST_CONFIG } from "@/constants/constants";
import { deviceName } from "@/utils/deviceName";
import { MESH_OFFLINE_WARNING, relativeTime } from "@/utils/format";
import { onMenuKeydown } from "@/utils/menuKeys";
import {
  askVncPort,
  canConnectRustDesk,
  connectRustDesk,
  REMOTE_TOOLS,
  remoteToolsHint,
} from "./remoteAccess";

const props = defineProps({
  agent: { type: Object, required: true },
  rustdesk: Object,
  compact: Boolean,
});
const $q = useQuasar();
const menu = ref(null);
const open = ref(false);
const align = computed(() =>
  props.compact ? ($q.screen.width < 600 ? "middle" : "end") : "start",
);
const status = ref(null);
const offline = computed(() => props.agent.status !== "online");
const menuLabel = computed(
  () => `Remote Control for ${deviceName(props.agent)}`,
);

// The summary already has the status. Table rows only request it on open.
// Never apply a late response to another device or a reopened menu.
watch(
  () => props.agent.agent_id,
  () => {
    open.value = false;
  },
);
watch(open, async (show, _, onCleanup) => {
  status.value = null;
  if (!show || props.rustdesk) return;
  let current = true;
  onCleanup(() => {
    current = false;
  });
  const result = await fetchAgentRustDesk(
    props.agent.agent_id,
    SILENT_REQUEST_CONFIG,
  ).catch(() => null);
  if (current) status.value = result;
});

const methods = computed(() => {
  const agent = props.agent;
  const rustdesk = props.rustdesk ?? status.value;
  const warning = offline.value && MESH_OFFLINE_WARNING;
  return [
    {
      icon: "desktop_windows",
      label: "Remote Control (Mesh)",
      caption: warning || "Browser session via Mesh Agent",
      run: () => runTakeControl(agent.agent_id),
    },
    canConnectRustDesk(rustdesk) && {
      icon: "cast_connected",
      label: "RustDesk",
      caption: `Desktop client · ID ${rustdesk.rustdesk_id}`,
      run: () => connectRustDesk($q, agent, rustdesk),
    },
    {
      icon: "screen_share",
      label: "VNC",
      caption: warning || "Choose a VNC port via MeshCentral",
      run: () => askVncPort($q, agent.agent_id),
    },
  ].filter(Boolean);
});
// Quasar chooses above/below on first paint. Recheck after the async row appears.
watch(
  methods,
  () => {
    if (open.value) menu.value?.updatePosition();
  },
  { flush: "post" },
);
</script>

<style scoped>
.remote-control .q-icon:last-of-type {
  margin-left: 4px;
}
.remote-method {
  padding: 10px 12px;
  overflow-wrap: anywhere;
}
.remote-method .q-item__section--side {
  padding-right: 12px;
  color: var(--rmm-accent-text);
}
.remote-tools .q-btn {
  width: 100%;
}
</style>
