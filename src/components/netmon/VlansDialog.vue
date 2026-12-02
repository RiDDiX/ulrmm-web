<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<template>
  <q-dialog ref="dialogRef" aria-labelledby="vlans-title" @hide="onDialogHide">
    <q-card class="q-dialog-plugin" style="width: 90vw; max-width: 1280px">
      <DialogHeader
        title-id="vlans-title"
        title="VLANs"
        subtitle="Per site: the subnets of each VLAN and the types that belong in it"
      >
        <template #actions>
          <q-btn
            dense
            flat
            icon="refresh"
            aria-label="Reload VLANs and check"
            :disable="!site"
            @click="load"
          >
            <q-tooltip>Load the VLANs and the check again</q-tooltip>
          </q-btn>
        </template>
      </DialogHeader>
      <div class="rmm-toolbar">
        <rmm-select
          v-model="site"
          :options="siteOptions"
          label="Site"
          map-options
          filterable
          class="vlans-site"
        />
        <q-space />
        <template v-if="canManage && site">
          <q-btn
            v-if="available > 0"
            :label="`Import from UniFi/OPNsense (${available})`"
            dense
            flat
            no-caps
            icon="download"
            class="q-pl-sm q-pr-md"
            :loading="importing"
            @click="runImport"
          >
            <q-tooltip
              >Adds the synced VLANs this site does not have yet</q-tooltip
            >
          </q-btn>
          <q-btn
            label="New VLAN"
            dense
            unelevated
            no-caps
            color="primary"
            icon="add"
            class="q-pl-sm q-pr-md"
            :disable="!!editing"
            @click="edit(null)"
          />
        </template>
      </div>
      <q-tabs
        v-model="tab"
        align="left"
        inline-label
        indicator-color="primary"
        active-color="primary"
        no-caps
        dense
        class="q-px-sm"
      >
        <q-tab name="vlans" icon="lan" :label="`VLANs (${vlans.length})`" />
        <q-tab
          name="check"
          icon="rule"
          :label="
            warnings
              ? `Check (${warnings} ${warnings === 1 ? 'warning' : 'warnings'})`
              : 'Check'
          "
        />
      </q-tabs>
      <q-separator />
      <EmptyState
        v-if="!site"
        class="q-pa-lg"
        icon="lan"
        title="Pick a site"
        text="VLANs and their rules belong to one site."
      />
      <q-tab-panels v-else v-model="tab" keep-alive class="vlans-panels">
        <q-tab-panel name="vlans" class="q-pa-sm">
          <div class="rmm-muted text-caption q-mb-sm">
            A type listed in any VLAN of the site is checked: devices and agents
            of that type warn in every VLAN that does not list it. Agents count
            with their addresses inside the site's subnets only.
          </div>
          <q-banner
            v-if="imported"
            dense
            rounded
            class="bg-info q-mb-sm"
            role="status"
          >
            {{
              imported.created === 1
                ? "1 VLAN imported"
                : `${imported.created} VLANs imported`
            }}<template v-if="imported.skipped?.length">, skipped:</template>
            <ul v-if="imported.skipped?.length" class="q-my-xs q-pl-md">
              <li v-for="(s, i) in imported.skipped" :key="i">
                VLAN {{ s.vid }}: {{ s.reason }}
              </li>
            </ul>
            <template #action>
              <q-btn
                flat
                dense
                no-caps
                label="Dismiss"
                @click="imported = null"
              />
            </template>
          </q-banner>
          <q-card v-if="editing" flat bordered class="q-mb-sm">
            <q-form @submit="save">
              <q-card-section class="q-gutter-y-sm">
                <div class="text-subtitle2">
                  {{ editing.id ? `Edit VLAN ${editing.vid}` : "New VLAN" }}
                </div>
                <div class="row q-col-gutter-sm">
                  <q-input
                    v-model.number="form.vid"
                    type="number"
                    label="VLAN ID"
                    min="1"
                    max="4094"
                    dense
                    outlined
                    class="col-12 col-sm-3"
                    :rules="[vidRule]"
                  />
                  <q-input
                    v-model="form.name"
                    label="Name"
                    maxlength="64"
                    dense
                    outlined
                    class="col-12 col-sm-9"
                    :rules="[nameRule]"
                  />
                </div>
                <q-input
                  v-model="form.subnets"
                  label="Subnets"
                  :hint="`IPv4 networks, comma separated, up to ${MAX_SUBNETS}, e.g. 10.0.20.0/24`"
                  dense
                  outlined
                  :rules="[subnetsRule]"
                />
                <q-select
                  v-model="form.allowed_kinds"
                  :options="VLAN_KINDS"
                  label="Allowed types"
                  hint="Types that belong in this VLAN; empty allows none of the checked types"
                  multiple
                  use-chips
                  emit-value
                  map-options
                  dense
                  outlined
                  options-dense
                />
              </q-card-section>
              <q-card-actions align="right">
                <q-btn flat no-caps label="Cancel" @click="editing = null" />
                <q-btn
                  unelevated
                  no-caps
                  color="primary"
                  type="submit"
                  label="Save"
                  :loading="saving"
                />
              </q-card-actions>
            </q-form>
          </q-card>
          <q-table
            dense
            flat
            class="rmm-table"
            row-key="id"
            :rows="vlans"
            :columns="VLAN_COLUMNS"
            :loading="loading"
            hide-pagination
            virtual-scroll
            :pagination="{ rowsPerPage: 0, sortBy: 'vid' }"
            style="max-height: 50vh"
          >
            <template #no-data>
              <div
                v-if="!loading"
                class="full-width column flex-center q-gutter-sm q-py-md"
              >
                <template v-if="error">
                  <q-icon name="error_outline" color="negative" size="24px" />
                  <div>{{ error }}</div>
                  <q-btn
                    outline
                    dense
                    color="primary"
                    label="Retry"
                    @click="load"
                  />
                </template>
                <EmptyState
                  v-else
                  class="full-width"
                  icon="lan"
                  title="No VLANs at this site"
                  text="Add each VLAN with its subnets and the types that belong in it."
                />
              </div>
            </template>
            <template #body-cell-actions="props">
              <q-td :props="props" auto-width>
                <template v-if="canManage">
                  <q-btn
                    dense
                    flat
                    round
                    size="sm"
                    icon="edit"
                    :aria-label="`Edit VLAN ${props.row.vid}`"
                    @click="edit(props.row)"
                  >
                    <q-tooltip>Edit this VLAN</q-tooltip>
                  </q-btn>
                  <q-btn
                    dense
                    flat
                    round
                    size="sm"
                    icon="delete"
                    color="negative"
                    :aria-label="`Delete VLAN ${props.row.vid}`"
                    @click="remove(props.row)"
                  >
                    <q-tooltip>Delete this VLAN</q-tooltip>
                  </q-btn>
                </template>
              </q-td>
            </template>
          </q-table>
        </q-tab-panel>
        <q-tab-panel name="check" class="q-pa-sm">
          <q-table
            dense
            flat
            class="rmm-table"
            :row-key="(r) => `${r.type}-${r.id}`"
            :rows="shownChecks"
            :columns="CHECK_COLUMNS"
            :loading="loading"
            hide-pagination
            virtual-scroll
            :pagination="{ rowsPerPage: 0 }"
            style="max-height: 55vh"
          >
            <template #top>
              <div class="rmm-toolbar full-width">
                <q-toggle
                  v-model="warningsOnly"
                  :label="`Warnings only (${warnings})`"
                  dense
                />
                <q-space />
                <span class="rmm-muted rmm-num"
                  >{{ shownChecks.length }} of {{ checks.length }}</span
                >
              </div>
            </template>
            <template #no-data>
              <div
                v-if="!loading"
                class="full-width text-center rmm-muted q-py-md"
              >
                {{
                  error ||
                  (checks.length
                    ? "No warnings"
                    : "Nothing to check at this site")
                }}
              </div>
            </template>
            <template #body-cell-status="props">
              <q-td :props="props">
                <span class="rmm-pill" :class="statusMeta(props.value).cls">{{
                  statusMeta(props.value).label
                }}</span>
              </q-td>
            </template>
            <template #body-cell-kind="props">
              <q-td :props="props">
                <q-icon
                  :name="kindMeta(props.row.kind).icon"
                  size="18px"
                  class="rmm-muted q-mr-xs"
                  aria-hidden="true"
                />{{ props.value }}
              </q-td>
            </template>
          </q-table>
        </q-tab-panel>
      </q-tab-panels>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { useStore } from "vuex";
import DialogHeader from "@/components/ui/DialogHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import RmmSelect from "@/components/ui/RmmSelect.vue";
import {
  fetchSiteVlans,
  fetchVlanCheck,
  fetchVlanImport,
  importVlans,
  removeVlan,
  saveVlan,
} from "@/api/netmon";
import {
  MAX_SUBNETS,
  VLAN_KINDS,
  VLAN_STATUS,
  kindMeta,
  parseSubnets,
  vlanText,
} from "@/components/netmon/netmon";
import { useSiteDropdown } from "@/composables/clients";
import { NO_VALUE } from "@/utils/format";
import { notifySuccess } from "@/utils/notify";

defineEmits(Array.from(useDialogPluginComponent.emits));
const $q = useQuasar();
const store = useStore();
const { dialogRef, onDialogHide } = useDialogPluginComponent();

// unset until the server sends the flag; it checks every call anyway
const canManage = computed(
  () => store.state.can_manage_network_devices !== false,
);

const tab = ref("vlans");
const vlans = ref([]);
const checks = ref([]);
const loading = ref(false);
const error = ref("");
const warningsOnly = ref(false);
const editing = ref(null);
const saving = ref(false);
const form = reactive({ vid: null, name: "", subnets: "", allowed_kinds: [] });
const available = ref(0);
const importing = ref(false);
const imported = ref(null);

const warnings = computed(
  () => checks.value.filter((c) => c.status === "warning").length,
);
const shownChecks = computed(() =>
  warningsOnly.value
    ? checks.value.filter((c) => c.status === "warning")
    : checks.value,
);
const statusMeta = (status) => VLAN_STATUS[status] || VLAN_STATUS.none;

const VLAN_COLUMNS = [
  { name: "vid", label: "VLAN", field: "vid", align: "left", sortable: true },
  { name: "name", label: "Name", field: "name", align: "left", sortable: true },
  {
    name: "subnets",
    label: "Subnets",
    field: (r) => r.subnets.join(", ") || NO_VALUE,
    align: "left",
    classes: "rmm-mono",
  },
  {
    name: "allowed",
    label: "Allowed types",
    field: (r) =>
      r.allowed_kinds.map((k) => kindMeta(k).label).join(", ") || NO_VALUE,
    align: "left",
  },
  { name: "actions", label: "", field: "id", align: "right" },
];

const CHECK_COLUMNS = [
  {
    name: "status",
    label: "Status",
    field: "status",
    align: "left",
    sortable: true,
  },
  { name: "name", label: "Name", field: "name", align: "left", sortable: true },
  {
    name: "kind",
    label: "Type",
    field: (r) => kindMeta(r.kind).label,
    align: "left",
    sortable: true,
  },
  {
    name: "ips",
    label: "Addresses",
    field: (r) => r.ips.join(", ") || NO_VALUE,
    align: "left",
    classes: "rmm-mono",
  },
  {
    name: "vlan",
    label: "VLAN",
    field: (r) => vlanText(r.vlan),
    align: "left",
  },
  { name: "message", label: "Message", field: "message", align: "left" },
];

const vidRule = (v) =>
  (Number.isInteger(v) && v >= 1 && v <= 4094) || "1 to 4094";
const nameRule = (v) => !!v?.trim() || "Required";
const subnetsRule = (v) => parseSubnets(v).error || true;

// the site picked in the tree, else the only one there is
const { site, siteOptions, getSiteOptions } = useSiteDropdown();
const tree = store.state.selectedTree || "";
if (tree.startsWith("Site|")) site.value = Number(tree.split("|")[1]);
getSiteOptions().then(() => {
  const sites = siteOptions.value.filter((o) => !o.category);
  if (!site.value && sites.length === 1) site.value = sites[0].value;
});

// synced VLANs the import would add; 403 (quiet) for roles it refuses
async function loadAvailable(siteId) {
  if (!canManage.value) return;
  let count = 0;
  try {
    count = (await fetchVlanImport(siteId)).available;
  } catch {
    // no import for this role or site
  }
  if (siteId === site.value) available.value = count;
}

async function load() {
  const siteId = site.value;
  if (!siteId) return;
  loadAvailable(siteId);
  loading.value = true;
  error.value = "";
  try {
    const [list, check] = await Promise.all([
      fetchSiteVlans(siteId),
      fetchVlanCheck(siteId),
    ]);
    if (siteId === site.value) {
      vlans.value = list;
      checks.value = check;
    }
  } catch {
    if (siteId === site.value) error.value = "The VLANs could not be loaded.";
  }
  if (siteId === site.value) loading.value = false;
}

watch(
  site,
  () => {
    vlans.value = [];
    checks.value = [];
    editing.value = null;
    imported.value = null;
    available.value = 0;
    load();
  },
  { immediate: true },
);

function edit(vlan) {
  editing.value = { id: vlan?.id ?? null, vid: vlan?.vid };
  Object.assign(form, {
    vid: vlan?.vid ?? null,
    name: vlan?.name ?? "",
    subnets: (vlan?.subnets ?? []).join(", "),
    allowed_kinds: [...(vlan?.allowed_kinds ?? [])],
  });
}

async function save() {
  saving.value = true;
  try {
    await saveVlan(editing.value.id, {
      site: site.value,
      vid: form.vid,
      name: form.name.trim(),
      subnets: parseSubnets(form.subnets).subnets,
      allowed_kinds: form.allowed_kinds,
    });
    notifySuccess(`VLAN ${form.vid} was saved`);
    editing.value = null;
    load();
  } catch {
    // the error toast comes from the axios boot
  }
  saving.value = false;
}

function remove(vlan) {
  $q.dialog({
    title: `Delete VLAN ${vlan.vid} ${vlan.name}?`,
    message: "Devices and agents in its subnets are no longer checked by it.",
    cancel: { label: "Cancel", flat: true },
    ok: { label: "Delete", color: "negative" },
  }).onOk(async () => {
    try {
      await removeVlan(vlan.id);
      notifySuccess(`VLAN ${vlan.vid} was deleted`);
    } catch {
      // toast from axios layer
    }
    if (editing.value?.id === vlan.id) editing.value = null;
    load();
  });
}

async function runImport() {
  const siteId = site.value;
  importing.value = true;
  try {
    const result = await importVlans(siteId);
    if (siteId === site.value) imported.value = result;
  } catch {
    // the error toast comes from the axios boot
  }
  importing.value = false;
  if (siteId === site.value) load();
}
</script>

<style scoped>
.vlans-site {
  min-width: 260px;
}

.vlans-panels {
  min-height: 55vh;
}
</style>
