<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <div v-if="synced || placement" class="col-12 col-sm-6 col-md-4">
    <q-card flat class="rmm-card detail-card">
      <div class="rmm-card__header">
        <div class="rmm-card__title">Switch &amp; VLAN</div>
        <HelpTip
          text="Where the device sits in the network, from the UniFi or OPNsense sync (Global Settings > Network). Site VLAN comes from the site's VLANs under Network devices"
        />
      </div>
      <div class="rmm-card__body rmm-kv">
        <template v-if="synced">
          <span>VLAN</span>
          <span>{{ vlan || NO_VALUE }}</span>
          <template v-if="info.switch">
            <span>Switch / port</span>
            <span
              >{{ info.switch
              }}<template v-if="info.port"> / {{ info.port }}</template></span
            >
          </template>
          <template v-if="info.ap">
            <span>Access point</span>
            <span
              >{{ info.ap
              }}<template v-if="info.ssid">, {{ info.ssid }}</template></span
            >
          </template>
          <template v-else-if="info.ssid">
            <span>SSID</span>
            <span>{{ info.ssid }}</span>
          </template>
          <span>Source</span>
          <span>{{ SOURCES[info.source] || info.source || NO_VALUE }}</span>
        </template>
        <template v-if="placement">
          <span>Site VLAN</span>
          <span>
            {{ vlanText(placement.vlan) }}
            <span
              v-if="placement.status === 'warning'"
              class="rmm-pill rmm-pill--warning q-ml-xs"
              >{{ VLAN_STATUS.warning.label }}</span
            >
            <span
              v-if="placement.status === 'warning' && placement.message"
              class="rmm-muted text-caption block"
              >{{ placement.message }}</span
            >
          </span>
        </template>
      </div>
    </q-card>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import HelpTip from "@/components/ui/HelpTip.vue";
import { fetchAgentVlan } from "@/api/netmon";
import { VLAN_STATUS, vlanText } from "@/components/netmon/netmon";
import { NO_VALUE } from "@/utils/format";

// network_info: {} or {mac, ip, vlan_id, vlan_name, switch, port, ap, ssid,
// source, last_seen}
const props = defineProps({
  info: { type: Object, default: null },
  agentId: { type: String, default: "" },
});

const SOURCES = { unifi: "UniFi", opnsense: "OPNsense" };

const synced = computed(() => {
  const i = props.info;
  return !!(i && (i.vlan_id || i.vlan_name || i.switch || i.ap));
});

const vlan = computed(() => {
  const i = props.info;
  if (!i) return "";
  const id = i.vlan_id;
  if (i.vlan_name && id) return `${i.vlan_name} (${id})`;
  return i.vlan_name || (id ? `VLAN ${id}` : "");
});

// {vlan, status, message} from the site's VLANs; no line without a VLAN
// match or a warning, nor without the permission (403)
const check = ref(null);
const placement = computed(() =>
  check.value?.vlan || check.value?.status === "warning" ? check.value : null,
);

watch(
  () => props.agentId,
  async (agentId) => {
    check.value = null;
    if (!agentId) return;
    try {
      const reply = await fetchAgentVlan(agentId);
      if (agentId === props.agentId) check.value = reply;
    } catch {
      // 403: no role for it; anything else leaves the line out as well
    }
  },
  { immediate: true },
);
</script>
