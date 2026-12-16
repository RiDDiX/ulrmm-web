<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useQuasar } from "quasar";
import { useTimestamp } from "@vueuse/core";
import { fetchConsoleStepUp } from "@/api/accounts";
import EmptyState from "@/components/ui/EmptyState.vue";
import BackupOverview from "@/components/backups/BackupOverview.vue";
import BackupPoint from "@/components/backups/BackupPoint.vue";
import BackupRunDetails from "@/components/backups/BackupRunDetails.vue";
import {
  backupOverview,
  trackingLabel,
  verificationSummary,
} from "@/components/backups/backupOverview";
import { fetchAgents } from "@/api/agents";
import { endpoint } from "@/api/http";
import { useAgentTab } from "@/components/agents/useAgentTab";
import BackupConfigFields from "@/components/backups/BackupConfigFields.vue";
import BackupPolicyDialog from "@/components/backups/BackupPolicyDialog.vue";
import BackupReadiness from "@/components/backups/BackupReadiness.vue";
import { useStore } from "vuex";
import BackupRecovery from "@/components/backups/BackupRecovery.vue";
import BackupStorage from "@/components/backups/BackupStorage.vue";
import BackupRunPanel from "@/components/backups/BackupRunPanel.vue";
import {
  HOLD_CAUSE,
  TRIGGERS,
  VSS_METHOD,
  deletePointPrompt,
  isVolumeMethod,
  returnFocus,
  copy,
  devicePayload,
  fieldErrors,
  fieldLabel,
  formFromEffective,
  hookConfirmPath,
  deviceSaveBody,
  needsReload,
  pointMarks,
  refusalText,
  reloadState,
  restoreChoice,
  restoreChoices,
  runStatus,
  runActive,
  stepUpText,
  syncLabel,
  syncState,
  valueText,
} from "@/components/backups/backups";
import { stepUpCall, serverErrors } from "@/components/vault/stepUp";
import { fmtBytes } from "@/utils/format";
import { notifyInfo, notifySuccess } from "@/utils/notify";

const $q = useQuasar();
const store = useStore();
const api = endpoint("/imaging/agents");
const imaging = endpoint("/imaging");
const tab = ref("points");
const now = useTimestamp({ interval: 30_000 });
const activePanel = ref(null);
const recovery = ref(null);
const sections = ref(null);
function showSection(name) {
  tab.value = name;
  nextTick(() =>
    sections.value?.$el.querySelector('[aria-selected="true"]')?.focus(),
  );
}
const verification = ref({});
// A zero-byte transfer can also be a normal full. Only creation identifies a synthetic point.
const syntheticIds = ref(new Set());
const info = ref(null),
  form = ref({}),
  resets = ref([]),
  targetRows = ref([]),
  shownRun = ref(null),
  assignPolicies = ref(null),
  holdNote = ref(null),
  busy = ref(false),
  message = ref("");
const approval = ref(null),
  grant = ref(null),
  disk = ref(""),
  uuid = ref(""),
  targetSize = ref(""),
  targetSector = ref(null),
  restoreVolume = ref(""),
  confirmed = ref(false);
const targets = ref([]),
  targetId = ref(""),
  loadingTargets = ref(false);
let actionGeneration = 0,
  checkTimer = null;
const {
  selectedAgent,
  agentPlatform,
  formatDate,
  error,
  errorMessage,
  loading,
  load,
} = useAgentTab({
  fetch: (id) => api.get(`/${id}/`),
  accept: (data) => {
    // unsaved edits and pending resets survive a reload
    const next = reloadState(
      info.value?.effective?.fields,
      form.value,
      resets.value,
      data.effective?.fields,
    );
    info.value = data;
    form.value = next.form;
    resets.value = next.resets;
    if (data.can_manage && !targetRows.value.length)
      imaging
        .get("/targets/", { silent: true })
        .then((rows) => (targetRows.value = rows))
        .catch(() => {});
  },
  clear: () => {
    actionGeneration += 1;
    clearTimeout(checkTimer);
    tab.value = "points";
    recovery.value = null;
    verification.value = {};
    syntheticIds.value.clear();
    info.value = null;
    approval.value = null;
    grant.value = null;
    resets.value = [];
    shownRun.value = null;
    assignPolicies.value = null;
    holdNote.value = null;
    message.value = "";
    busy.value = false;
  },
  forbidden: "Your role cannot view system images for this device.",
  failed: "System images could not be loaded.",
});
const writable = computed(
  () =>
    info.value?.can_manage &&
    info.value.capability.supported &&
    info.value.storage.configured &&
    !error.value,
);
const payload = computed(() =>
  devicePayload(form.value, info.value?.effective?.fields, resets.value),
);
const dirty = computed(
  () =>
    !!info.value &&
    (Object.keys(payload.value.set).length > 0 ||
      payload.value.reset.length > 0),
);
// without the target list the field still names the current target
const targetOptions = computed(() =>
  targetRows.value.length || info.value?.config.target == null
    ? targetRows.value
    : [{ id: info.value.config.target, name: info.value.config.destination }],
);
// a background reload merges unsaved edits and keeps the tab on failure
const reloadIdle = () => {
  if (!busy.value && !loading.value) load({ quiet: true });
};
const pendingPoll = setInterval(() => {
  if (needsReload(info.value) && !document.hidden) reloadIdle();
}, 10_000);
onBeforeUnmount(() => {
  clearInterval(pendingPoll);
  clearTimeout(checkTimer);
});
function checkRequested() {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(reloadIdle, 10_000);
}
// Keep the final log available in Diagnostics while the tab reloads.
function runEnded(run) {
  shownRun.value = run;
  load();
}
const undoReset = (key) =>
  (resets.value = resets.value.filter((item) => item !== key));
function resetField(key) {
  resets.value = [...new Set([...resets.value, key])];
  form.value = {
    ...form.value,
    [key]: copy(info.value.effective.fields[key].value),
  };
}
const native = computed(() => info.value?.capability.native);
const isLinuxOffline = (image) =>
  image?.native?.method === "linux-offline-disk-v1";
const isMac = (image) => image?.native?.method === "macos-timemachine-disk-v1";
const isWindows = (image) => image?.native?.method === "windows-wbadmin-tar-v1";
const isVss = (image) => image?.native?.method === VSS_METHOD;
const isVolumes = (image) => isVolumeMethod(image?.native?.method);
const needsTargetDisk = (image) => isWindows(image) || isVolumes(image);
// a restore of a volume point writes its system disk or one other volume
const choices = computed(() => restoreChoices(approval.value?.image?.native));
const choice = computed(() =>
  restoreChoice(approval.value?.image?.native, restoreVolume.value),
);
const showLegacyPairing = computed(
  () =>
    !native.value?.method ||
    isLinuxOffline(info.value?.capability) ||
    info.value?.pairing,
);
const nativeCommand = computed(() => {
  const current = grant.value;
  if (!current?.image?.native?.method || isVolumes(current.image)) return "";
  const verb = current.mode === "restore" ? "imaging-fetch" : "imaging-capture";
  const iface =
    current.network_mode === "internal"
      ? " --interface WIREGUARD_INTERFACE"
      : "";
  const output =
    current.mode === "restore" ? " --output NEW_ARTIFACT_PATH" : "";
  return `ulrmm-agent ${verb} --url URL --image ${current.image.id} --target "${current.target}" --disk "${current.disk}" --network-mode ${current.network_mode}${iface}${output}`;
});
// the assigned policies this device can join, as the old device dialog did
// the dialog unmounts on close; the focus goes back to this button
let restoreAssign = null;
function openAssign() {
  restoreAssign = returnFocus();
  return action(
    () => imaging.get("/policies/", { silent: true }),
    (rows) =>
      (assignPolicies.value = rows.filter((row) => row.scope === "assigned")),
  );
}
function closeAssign() {
  assignPolicies.value = null;
  restoreAssign?.();
}
const summary = computed(
  () => info.value && backupOverview(info.value, now.value),
);
const active = computed(() =>
  runActive(info.value?.active_run) ? info.value.active_run : null,
);
const pickedRun = computed(() => {
  if (shownRun.value && shownRun.value.id !== active.value?.id)
    return shownRun.value;
  return active.value ? null : info.value?.runs?.[0];
});
const cacheLimit = (run) =>
  info.value.images.find((p) => p.id === run.image)?.storage_v2?.capture
    ?.cache_mib;
const protectionScopes = computed(() =>
  [
    { kind: "policies", label: "Policy", row: info.value.policy },
    {
      kind: "targets",
      label: "Target",
      row: targetOptions.value.find((t) => t.id === info.value.config.target),
    },
  ].filter((scope) => scope.row),
);
const recoveryPoint = computed(
  () =>
    recovery.value &&
    info.value?.images.find(
      (row) => row.id === recovery.value.id && row.status === "verified",
    ),
);
function recover(row, view = "files") {
  if (store.state.is_superuser) recovery.value = { id: row.id, view };
  else if (info.value.can_restore) authorize("restore", row);
}

const refreshVersion = ref(0);
function refresh() {
  refreshVersion.value++;
  load();
}
// Only request the latest point's jobs when the console is already unlocked.
// All other checks go through the recovery dialog, including key unlock.
watch(
  [
    () => summary.value?.latest?.id,
    () => summary.value?.latest?.verified_at,
    () => store.state.is_superuser,
    refreshVersion,
  ],
  async (_, _previous, onCleanup) => {
    const point = summary.value?.latest;
    if (!store.state.is_superuser) verification.value = {};
    if (!point || !store.state.is_superuser || point.storage_v2?.mode === "zk")
      return;
    delete verification.value[point.id];
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const { signal } = controller;
    try {
      const { remaining } = await fetchConsoleStepUp();
      if (signal.aborted || !(remaining > 0)) return;
      const { jobs } = await imaging.post(
        `/recovery/${point.id}/jobs/`,
        {},
        { silent: true, signal },
      );
      if (!signal.aborted && !recovery.value)
        verification.value[point.id] = verificationSummary(jobs);
    } catch {
      // Recovery may require a new step-up. The point itself is still available.
    }
  },
);
// image: the point a refusal (409 with a reason) is about
async function action(run, success, image = null) {
  if (busy.value) return;
  const id = selectedAgent.value;
  const generation = ++actionGeneration;
  message.value = "";
  busy.value = true;
  try {
    const current = () =>
      selectedAgent.value === id && actionGeneration === generation;
    const result = await run(id, current);
    if (!current() || result === null) return;
    success(result);
    await load();
  } catch (err) {
    if (selectedAgent.value !== id || actionGeneration !== generation) return;
    const refusal = refusalText(err, image, formatDate.value);
    message.value = refusal ?? fieldErrors(serverErrors(err)).join(" ");
    // the point moved meanwhile: show its state now
    if (refusal) load({ quiet: true });
  } finally {
    if (actionGeneration === generation) busy.value = false;
  }
}
// the browser checks min and max before the form rules and cannot focus a
// field in a closed group: open it for both
function revealInvalidField(element) {
  const group = element.closest("details");
  if (group) group.open = true;
}
function save() {
  const body = deviceSaveBody(payload.value, native.value?.volumes);
  return action(
    (id, current) =>
      stepUpCall($q, (config) =>
        current() ? api.put(`/${id}/`, body, config) : null,
      ),
    () => {
      // saved: the reload starts from the server's values again
      resets.value = [];
      form.value = formFromEffective(info.value.effective?.fields);
      notifySuccess("Backup configuration saved");
    },
  );
}
// at the device or at the policy whose pin is stale; the reload shows it
const confirmHook = (entry) =>
  action(
    (id, current) =>
      stepUpCall($q, (config) =>
        current()
          ? imaging.post(
              hookConfirmPath(entry, id),
              { script_id: entry.script_id, sha256: entry.sha256 },
              config,
            )
          : null,
      ),
    () => notifySuccess("Hook confirmed"),
  );
const protect = (image, value) =>
  action(
    (id, current) => {
      const call = (config) =>
        current()
          ? api.post(
              `/${id}/images/${image.id}/protect/`,
              { protected: value },
              config,
            )
          : null;
      // lifting the protection lets retention delete the point: step-up
      return value ? call({ silent: true }) : stepUpCall($q, call);
    },
    () =>
      notifySuccess(value ? "Point protected" : "Point no longer protected"),
    image,
  );
// a 409 means the change moved or was decided meanwhile: show it again;
// confirming a change of hooks or one that lowers retention needs the
// step-up, whose reason stays shown with this change
function synthetic(image) {
  $q.dialog({
    title: "Create synthetic full?",
    message:
      "Create a new point using the verified blocks of this backup. Its retention period may be extended.",
    cancel: true,
  }).onOk(() =>
    action(
      (id, current) =>
        stepUpCall($q, (config) =>
          current()
            ? api.post(`/${id}/images/${image.id}/synthetic/`, {}, config)
            : null,
        ),
      ({ image_id }) => {
        syntheticIds.value.add(image_id);
        notifySuccess("Synthetic full created");
      },
      image,
    ),
  );
}
function releaseLock(image) {
  $q.dialog({
    title: "Release governance lock?",
    message:
      "This allows deletion before the retention period ends. The reason is recorded in the audit log.",
    prompt: {
      model: "",
      type: "text",
      isValid: (v) => !!v.trim() && v.length <= 255,
    },
    cancel: true,
    ok: { label: "Release lock", color: "negative" },
  }).onOk((reason) =>
    action(
      (id, current) =>
        stepUpCall($q, (config) =>
          current()
            ? imaging.post(`/locks/${image.id}/release/`, { reason }, config)
            : null,
        ),
      () => notifySuccess("Governance lock released"),
      image,
    ),
  );
}
function decideHold(choice) {
  const { id, proposed_hash } = info.value.hold;
  return action(
    (agent, current) =>
      stepUpCall($q, (config) =>
        current()
          ? imaging
              .post(
                `/holds/${id}/confirm/`,
                { action: choice, proposed_hash },
                config,
              )
              .catch((e) => {
                if (e?.response?.status === 409) load();
                const text = stepUpText(e);
                if (text) holdNote.value = { hash: proposed_hash, text };
                throw e;
              })
          : null,
      ),
    () =>
      notifySuccess(
        choice === "confirm" ? "Held change confirmed" : "Held change rejected",
      ),
  );
}
// a manual request returns the point that is already open
const queue = () => {
  const open = new Set(info.value.images.map((image) => image.id));
  return action(
    (id) => api.post(`/${id}/capture/`, {}),
    (point) =>
      open.has(point.id)
        ? notifyInfo("A backup point is already open.")
        : notifySuccess("Backup requested"),
  );
};
const recheck = (image) =>
  action(
    (id) => api.post(`/${id}/images/${image.id}/recheck/`, {}),
    () =>
      notifySuccess(
        "Block check requested. The point shows a new verification time when it passes.",
      ),
  );
async function authorize(mode, image = null) {
  const selection = { image, mode, agent: selectedAgent.value };
  approval.value = selection;
  message.value = "";
  disk.value = mode === "capture" ? image?.native?.source_id || "" : "";
  uuid.value = mode === "capture" ? image?.native?.device_uuid || "" : "";
  targetSize.value = "";
  targetSector.value = null;
  restoreVolume.value = "";
  confirmed.value = false;
  targetId.value = mode === "restore" ? selection.agent : "";
  targets.value = [];
  if (mode !== "restore") return;
  loadingTargets.value = true;
  try {
    const devices = await fetchAgents({ detail: false });
    if (
      approval.value?.image === image &&
      selectedAgent.value === selection.agent
    )
      targets.value = devices.map((device) => ({
        label: `${device.effective_name} · ${device.client} / ${device.site}`,
        value: device.agent_id,
      }));
  } catch {
    if (
      approval.value?.image === image &&
      selectedAgent.value === selection.agent
    )
      message.value =
        "Could not load replacement devices. You can still select the source device.";
  } finally {
    if (
      approval.value?.image === image &&
      selectedAgent.value === selection.agent
    )
      loadingTargets.value = false;
  }
}
watch(
  [uuid, disk, targetId, targetSize, targetSector, restoreVolume],
  () => (confirmed.value = false),
  {
    flush: "sync",
  },
);
function issue() {
  const { image, mode, agent } = approval.value;
  if (agent !== selectedAgent.value) return;
  const diskId = disk.value.trim();
  const target = targetId.value || agent;
  const body = { device_uuid: uuid.value.trim(), disk_id: diskId };
  if (mode === "restore")
    Object.assign(body, {
      confirmed: confirmed.value,
      target_agent_id: targetId.value,
    });
  if (mode === "restore" && needsTargetDisk(image))
    Object.assign(body, {
      raw_size: Number(targetSize.value),
      sector_size: targetSector.value,
    });
  if (mode === "restore" && choice.value.mount)
    body.volume = choice.value.mount;
  return action(
    (id, current) =>
      stepUpCall($q, (config) =>
        current()
          ? api.post(
              mode === "pair"
                ? `/${id}/pair/`
                : `/${id}/images/${image.id}/${mode}-access/`,
              body,
              config,
            )
          : null,
      ),
    (result) => {
      approval.value = null;
      grant.value = { ...result, mode, image, target, disk: diskId };
    },
  );
}
function revokePairing() {
  const agent = selectedAgent.value;
  $q.dialog({
    title: "Unpair offline capture?",
    message: "This revokes the pairing and any capture grants it issued.",
    ok: { label: "Unpair", color: "negative" },
    cancel: true,
  }).onOk(() => {
    if (selectedAgent.value === agent)
      action(
        (id, current) =>
          stepUpCall($q, (config) =>
            current() ? api.delete(`/${id}/pair/`, config) : null,
          ),
        () => notifySuccess("Offline capture unpaired"),
      );
  });
}
function cancelImage(image) {
  const agent = selectedAgent.value;
  $q.dialog({
    title: "Discard incomplete image?",
    message: image.id,
    ok: { label: "Discard", color: "negative" },
    cancel: true,
  }).onOk(() => {
    if (selectedAgent.value === agent)
      action(
        (id) => api.post(`/${id}/images/${image.id}/cancel/`, {}),
        () => notifySuccess("Capture cancelled"),
      );
  });
}
// a verified point waits for the deletion delay and can be cancelled until
// then (202); a failed one goes at once (204)
async function deleteImage(image) {
  const agent = selectedAgent.value;
  const verified = image.status === "verified";
  const hours = verified
    ? await imaging
        .get("/protection/", { silent: true })
        .then((reply) => reply.delete_delay_hours)
        .catch(() => null)
    : null;
  if (selectedAgent.value !== agent) return;
  $q.dialog({
    ...deletePointPrompt(image, formatDate, hours),
    prompt: verified
      ? {
          model: "",
          type: "text",
          label: "Reason (optional)",
          maxlength: 255,
          outlined: true,
        }
      : undefined,
    ok: { label: "Delete", color: "negative" },
    cancel: true,
  }).onOk((reason) => {
    if (selectedAgent.value === agent)
      action(
        (id, current) =>
          stepUpCall($q, (config) =>
            current()
              ? api.delete(`/${id}/images/${image.id}/`, {
                  ...config,
                  data: reason?.trim() ? { reason: reason.trim() } : undefined,
                })
              : null,
          ),
        (point) =>
          point?.delete_after
            ? notifyInfo(
                `Deletion requested. The point is deleted at ${formatDate.value(point.delete_after)} unless the deletion is cancelled.`,
              )
            : notifySuccess("System image deleted"),
        image,
      );
  });
}
const cancelDelete = (image) =>
  action(
    (id) => api.post(`/${id}/images/${image.id}/cancel-delete/`, {}),
    () => notifySuccess("Deletion cancelled"),
    image,
  );
function acknowledge(image) {
  const agent = selectedAgent.value;
  $q.dialog({
    title: "Acknowledge the abnormal change?",
    message:
      "Check the point first: a sudden jump in changed data can mean that files were encrypted. Retention of this device then deletes points again.",
    ok: { label: "Acknowledge", color: "primary" },
    cancel: true,
  }).onOk(() => {
    if (selectedAgent.value === agent)
      action(
        (id, current) =>
          stepUpCall($q, (config) =>
            current()
              ? api.post(`/${id}/images/${image.id}/acknowledge/`, {}, config)
              : null,
          ),
        () => notifySuccess("Abnormal change acknowledged"),
        image,
      );
  });
}
</script>

<template>
  <section class="imaging q-pa-md" aria-label="Backups">
    <q-banner
      v-if="message || error"
      dense
      role="alert"
      class="rmm-banner-warning"
    >
      {{ message || errorMessage }}
      <template v-if="!info" #action>
        <q-btn dense flat label="Retry" :loading="loading" @click="load" />
      </template>
    </q-banner>
    <q-linear-progress
      v-if="loading && !info"
      indeterminate
      aria-label="Loading backups"
    />
    <template v-if="info">
      <BackupOverview
        :info="info"
        :summary="summary"
        :busy="busy"
        :loading="loading"
        :writable="writable"
        :error="!!error"
        :dirty="dirty"
        :verification="verification[summary.latest?.id]"
        :tracking="trackingLabel(activePanel?.detail.counters, native?.method)"
        @queue="queue"
        @refresh="refresh"
        @restore="recover"
        @settings="showSection('policy')"
        @verify="
          recover(
            $event,
            verification[$event.id]?.preview ? 'preview' : 'verify',
          )
        "
      />
      <BackupRunPanel
        v-if="active"
        ref="activePanel"
        :key="active.id"
        :agent-id="selectedAgent"
        :run="active"
        :can-manage="info.can_manage"
        @ended="runEnded"
      />
      <q-banner
        v-if="
          !info.capability.supported ||
          !info.storage.configured ||
          info.ready === false
        "
        class="rmm-banner-warning"
        dense
      >
        {{
          !info.capability.supported
            ? info.capability.reason
            : !info.storage.configured
              ? info.storage.problem || "Backup storage is not configured."
              : info.not_ready_reason || "Device is not ready."
        }}
        <template #action
          ><q-btn
            dense
            flat
            label="Diagnostics"
            @click="showSection('diagnostics')"
        /></template>
      </q-banner>
      <q-banner
        v-if="
          (info.hold ||
            info.sync?.state === 'error' ||
            info.hooks_suspended?.length) &&
          tab !== 'policy'
        "
        dense
        class="rmm-banner-warning"
        role="status"
      >
        {{
          info.hold
            ? "A settings change needs confirmation."
            : info.sync?.state === "error"
              ? "The device refused the latest settings."
              : "Backup hooks are suspended."
        }}
        <template #action
          ><q-btn
            flat
            dense
            label="Review settings"
            @click="showSection('policy')"
        /></template>
      </q-banner>
      <q-tabs
        v-model="tab"
        ref="sections"
        class="backup-tabs"
        align="left"
        inline-label
        dense
        no-caps
        active-color="primary"
        indicator-color="primary"
        aria-label="Backup sections"
      >
        <q-tab
          id="backup-tab-points"
          aria-controls="backup-points"
          name="points"
          icon="layers"
          ><span>Recovery<span class="wide"> points</span></span></q-tab
        >
        <q-tab
          id="backup-tab-diagnostics"
          aria-controls="backup-diagnostics"
          name="diagnostics"
          icon="speed"
          ><span
            ><span class="wide">Performance &amp; </span>Diagnostics</span
          ></q-tab
        >
        <q-tab
          id="backup-tab-policy"
          aria-controls="backup-policy"
          name="policy"
          icon="event"
          ><span>Policy<span class="wide"> &amp; schedule</span></span></q-tab
        >
      </q-tabs>
      <div
        v-show="tab === 'points'"
        id="backup-points"
        role="tabpanel"
        tabindex="0"
        aria-labelledby="backup-tab-points"
        class="rmm-card"
      >
        <div v-if="info.images.length" role="group" aria-label="Images">
          <BackupPoint
            v-for="row in info.images"
            :key="row.id"
            :row="row"
            :synthetic="syntheticIds.has(row.id)"
            :now="now"
            :verification="verification[row.id]"
          >
            <template #actions>
              <template
                v-if="row.status === 'verified' && store.state.is_superuser"
              >
                <q-btn
                  dense
                  flat
                  color="primary"
                  icon="folder_open"
                  label="Browse files"
                  @click="recover(row)"
                />
                <q-btn
                  dense
                  flat
                  label="Restore"
                  icon-right="arrow_drop_down"
                  aria-haspopup="menu"
                >
                  <q-menu>
                    <q-list>
                      <q-item
                        v-close-popup
                        clickable
                        @click="recover(row, 'center')"
                        ><q-item-section
                          >Delta / full restore</q-item-section
                        ></q-item
                      >
                      <q-item
                        v-close-popup
                        clickable
                        @click="recover(row, 'verify')"
                        ><q-item-section
                          >Verify / export P2V</q-item-section
                        ></q-item
                      >
                      <q-item
                        v-if="info.can_restore"
                        v-close-popup
                        clickable
                        :disable="busy || !!error"
                        @click="authorize('restore', row)"
                        ><q-item-section
                          >Authorize offline restore…</q-item-section
                        ></q-item
                      >
                    </q-list>
                  </q-menu>
                </q-btn>
              </template>
              <q-btn
                v-else-if="info.can_restore && row.status === 'verified'"
                dense
                flat
                color="primary"
                icon="restore"
                label="Restore…"
                :disable="busy || !!error"
                @click="authorize('restore', row)"
              />
            </template>
            <BackupStorage
              v-if="row.storage_v2?.mode === 'zk'"
              kind="point"
              :row="row"
            />
            <q-btn
              v-if="
                store.state.is_superuser &&
                pointMarks(row).locked &&
                row.storage_v2?.lock_mode === 'governance'
              "
              dense
              no-caps
              flat
              label="Release lock"
              :disable="busy || !!error"
              @click="releaseLock(row)"
            />
            <q-btn
              v-if="
                info.can_manage &&
                row.native?.method &&
                row.status === 'verified'
              "
              flat
              dense
              no-caps
              icon="library_add"
              label="Synthetic full"
              :disable="busy || !!error"
              @click="synthetic(row)"
            />
            <q-toggle
              v-if="info.can_manage && row.status === 'verified'"
              :model-value="!!row.protected"
              dense
              label="Protected"
              :disable="busy || !!error"
              @update:model-value="protect(row, $event)"
            />
            <q-btn
              v-if="
                info.can_manage &&
                ['waiting', 'uploading'].includes(row.status) &&
                (!row.native?.method || isLinuxOffline(row))
              "
              label="Capture access…"
              dense
              flat
              no-caps
              :disable="busy || !!error"
              @click="authorize('capture', row)"
            />
            <q-btn
              v-if="
                info.can_manage &&
                ['failed', 'waiting', 'uploading'].includes(row.status)
              "
              label="Discard…"
              dense
              flat
              no-caps
              :disable="busy || !!error"
              @click="cancelImage(row)"
            />
            <q-btn
              v-if="info.can_manage && pointMarks(row).suspicious"
              label="Acknowledge…"
              dense
              flat
              no-caps
              :disable="busy || !!error"
              @click="acknowledge(row)"
            />
            <q-btn
              v-if="info.can_manage && row.delete_after"
              label="Cancel deletion"
              dense
              flat
              no-caps
              :disable="busy || !!error"
              @click="cancelDelete(row)"
            />
            <q-btn
              v-else-if="
                info.can_manage && ['verified', 'failed'].includes(row.status)
              "
              label="Delete…"
              dense
              flat
              no-caps
              :disable="busy || !!error"
              @click="deleteImage(row)"
            />
          </BackupPoint>
        </div>
        <EmptyState
          v-else
          icon="backup"
          title="No recovery points yet"
          :text="
            writable
              ? 'Run the first backup or configure a schedule in Settings.'
              : 'Backups for this device will appear here.'
          "
        />
      </div>
      <div
        v-show="tab === 'diagnostics'"
        id="backup-diagnostics"
        role="tabpanel"
        tabindex="0"
        aria-labelledby="backup-tab-diagnostics"
        class="section-stack"
      >
        <template v-if="tab === 'diagnostics'">
          <section v-if="activePanel" class="rmm-card q-pa-md">
            <h4 class="rmm-card__title">
              Active run · {{ formatDate(activePanel.detail.created_at) }}
            </h4>
            <BackupRunDetails
              :detail="activePanel.detail"
              :lines="activePanel.log.lines"
              :cache-limit="cacheLimit(activePanel.detail)"
            />
          </section>
          <BackupRunPanel
            v-if="pickedRun"
            :key="pickedRun.id"
            history
            :agent-id="selectedAgent"
            :run="pickedRun"
            :cache-limit="cacheLimit(pickedRun)"
            :can-manage="info.can_manage"
            @ended="runEnded"
          />
          <q-list
            v-if="info.runs?.length"
            dense
            separator
            class="rmm-card q-py-sm"
            aria-label="Recent runs"
          >
            <q-item-label header>Recent runs</q-item-label>
            <q-item v-for="run in info.runs.slice(0, 10)" :key="run.id">
              <q-item-section>
                <q-item-label
                  >{{ formatDate(run.created_at) }} ·
                  {{ TRIGGERS[run.trigger] ?? run.trigger }}
                  <span
                    class="rmm-pill q-ml-xs"
                    :class="runStatus(run.status).cls"
                    >{{ runStatus(run.status).label }}</span
                  ></q-item-label
                >
                <q-item-label v-if="run.reason" caption>{{
                  run.reason
                }}</q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-btn
                  flat
                  dense
                  no-caps
                  label="Details"
                  :aria-label="`Details of the run ${formatDate(run.created_at)}`"
                  :disable="
                    run.id === info.active_run?.id || run.id === pickedRun?.id
                  "
                  @click="shownRun = run"
                />
              </q-item-section>
            </q-item>
          </q-list>

          <div class="support-grid">
            <BackupReadiness
              v-if="info.checks"
              class="rmm-card q-pa-md"
              :agent-id="selectedAgent"
              :checks="info.checks"
              :ready="info.ready"
              :not-ready-reason="info.not_ready_reason"
              :can-manage="info.can_manage"
              @requested="checkRequested"
            />
            <section class="rmm-card q-pa-md">
              <h4 class="rmm-card__title q-mb-sm">Device and storage</h4>
              <p>{{ info.capability.reason }}</p>
              <template v-if="native?.scope">
                <p v-if="info.capability.supported">
                  <strong>Agent capture</strong>
                  {{ native.ready ? "Ready" : "Waiting for preparation" }}
                </p>
                <p><strong>Backup scope</strong> {{ native.scope }}</p>
                <p><strong>Recovery</strong> {{ native.recovery }}</p>
                <p v-if="native.encryption">
                  <strong>Source and local backup encryption</strong>
                  {{ native.encryption }}
                </p>
              </template>
              <p v-if="info.at_rest">
                <strong
                  >Current backup folder ({{ info.config.destination }})</strong
                >
                {{ info.at_rest }}
              </p>
              <p
                v-if="
                  isMac(info.capability) && form.network_mode === 'internal'
                "
              >
                Internal-only macOS backups wait for a verifiable
                WireGuard-bound connection.
              </p>
              <p v-if="!info.storage.configured && info.storage.problem">
                {{ info.storage.problem }} Backups and checks wait until it is
                back.
              </p>
              <p v-else-if="!info.storage.configured">
                System images are not set up on this server yet.
                <template v-if="info.can_manage">
                  Set the folder in Global Settings > System Images, which also
                  shows the command that prepares it. Details are in the
                  <a
                    href="https://github.com/RiDDiX/ulrmm/blob/main/docs/CLIENT_IMAGING.md#server-setup"
                    target="_blank"
                    rel="noopener"
                    class="rmm-link"
                    >client imaging guide</a
                  >.
                </template>
              </p>
              <p v-else-if="info.can_manage">
                Stored on the ULRMM server in {{ info.storage.location }} ·
                {{ fmtBytes(info.storage.free_bytes) }} free. Backups wait while
                less than {{ fmtBytes(info.storage.reserve_bytes) }} would stay
                free.
              </p>
              <p v-for="use in info.usage ?? []" :key="use.target">
                This device stores {{ fmtBytes(use.stored_bytes) }} on target
                {{ use.name
                }}<template v-if="use.quota_bytes">
                  of a {{ fmtBytes(use.quota_bytes) }} quota</template
                >.
              </p>
            </section>
          </div>
        </template>
      </div>
      <div
        v-show="tab === 'policy'"
        id="backup-policy"
        role="tabpanel"
        tabindex="0"
        aria-labelledby="backup-tab-policy"
        class="section-stack"
      >
        <section class="rmm-card q-pa-md">
          <div class="policy-heading">
            <h4 class="rmm-card__title">
              {{ info.policy?.name ?? "Device settings" }}
            </h4>
            <span
              v-if="info.sync"
              class="rmm-pill"
              :class="syncState(info.sync.state).cls"
              >{{ syncState(info.sync.state).label }}</span
            >
            <q-space />
            <template v-if="info.can_manage">
              <router-link :to="{ name: 'Backups' }" class="rmm-link"
                >Backup policies</router-link
              >
              <q-btn
                v-if="native?.method"
                dense
                flat
                color="primary"
                icon="assignment"
                label="Assign a backup policy…"
                :disable="busy"
                @click="openAssign"
              />
            </template>
          </div>
          <div
            v-if="info.sync"
            class="rmm-muted text-caption q-mt-sm"
            role="status"
          >
            {{ syncLabel(info.sync, formatDate) }}
            <div v-for="item in info.sync.errors" :key="item.field">
              {{ fieldLabel(item.field) }}: {{ item.message }}
            </div>
          </div>
        </section>
        <q-banner
          v-if="info.hold"
          dense
          rounded
          class="rmm-banner-warning q-my-sm"
          role="status"
        >
          A backup settings change waits for confirmation because
          {{ HOLD_CAUSE[info.hold.cause] ?? info.hold.cause }} (by
          {{ info.hold.author || "an unknown user" }},
          {{ formatDate(info.hold.created_at) }}).
          <div v-if="holdNote && holdNote.hash === info.hold.proposed_hash">
            {{ holdNote.text }}
          </div>
          <q-markup-table
            flat
            dense
            wrap-cells
            class="rmm-table backup-facts q-mt-xs"
            aria-label="Held changes"
          >
            <thead>
              <tr>
                <th class="text-left">Setting</th>
                <th class="text-left">Now</th>
                <th class="text-left">After confirming</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="change in info.hold.changes" :key="change.field">
                <td data-label="Setting">{{ fieldLabel(change.field) }}</td>
                <td data-label="Now" style="white-space: pre-line">
                  {{ valueText(change.field, change.held, targetRows) }}
                </td>
                <td data-label="After confirming" style="white-space: pre-line">
                  {{ valueText(change.field, change.proposed, targetRows) }}
                </td>
              </tr>
            </tbody>
          </q-markup-table>
          <template v-if="info.can_manage" #action>
            <q-btn
              flat
              dense
              no-caps
              label="Reject"
              :disable="busy"
              @click="decideHold('reject')"
            />
            <q-btn
              flat
              dense
              no-caps
              color="primary"
              label="Confirm"
              :disable="busy"
              @click="decideHold('confirm')"
            />
          </template>
        </q-banner>

        <section
          v-if="store.state.is_superuser && protectionScopes.length"
          class="rmm-card q-pa-md"
        >
          <h4 class="rmm-card__title q-mb-xs">Encryption, WORM and capture</h4>
          <div class="text-caption rmm-muted">
            Changes apply to future backups across the selected policy or
            storage target.
          </div>
          <div
            v-for="scope in protectionScopes"
            :key="scope.kind + scope.row.id"
            class="row items-center justify-between q-mt-sm"
          >
            <span>{{ scope.label }} · {{ scope.row.name }}</span>
            <BackupStorage :kind="scope.kind" :row="scope.row" />
          </div>
        </section>
        <template v-if="info.capability.supported">
          <q-form
            @submit="save"
            @invalid.capture="revealInvalidField($event.target)"
            @validation-error="revealInvalidField($event.$el)"
            class="section-stack"
          >
            <BackupConfigFields
              v-if="info.effective"
              v-model="form"
              mode="device"
              :effective="info.effective"
              :targets="targetOptions"
              :internal="info.storage.internal"
              :volumes="
                isVolumes(info.capability) ? (native.volumes ?? []) : null
              "
              :windows="agentPlatform === 'windows'"
              :suspended="info.hooks_suspended ?? []"
              :can-run-scripts="info.can_run_scripts ?? false"
              :agent-id="selectedAgent"
              :disabled="!writable || busy"
              :pending="payload"
              @reset="resetField"
              @undo-reset="undoReset"
              @confirm-hook="confirmHook"
            />
            <!-- the form is long: keep the actions in view while scrolling -->
            <div v-if="info.can_manage && dirty" class="imaging-actions">
              <p v-if="writable">
                Save device settings before requesting a backup.
              </p>
              <q-btn
                label="Save device settings"
                type="submit"
                dense
                no-caps
                unelevated
                color="primary"
                :disable="!writable || busy"
              />
            </div>
          </q-form>
          <div
            v-if="info.can_manage && showLegacyPairing"
            class="rmm-card q-pa-md"
          >
            <p v-if="info.pairing">
              Offline capture paired with {{ info.pairing.disk_id }} until
              {{ formatDate(info.pairing.expires_at) }}.
            </p>
            <p v-else>
              Pair an offline recovery environment to claim scheduled backups
              automatically.
            </p>
            <q-btn
              :label="
                info.pairing
                  ? 'Replace capture pairing…'
                  : 'Pair offline capture…'
              "
              dense
              flat
              no-caps
              :disable="!writable || busy || dirty"
              @click="authorize('pair')"
            />
            <q-btn
              v-if="info.pairing"
              label="Unpair…"
              dense
              flat
              no-caps
              :disable="busy || !!error"
              @click="revokePairing"
            />
          </div>
        </template>
      </div>
      <BackupRecovery
        v-if="recoveryPoint && store.state.is_superuser"
        :key="recoveryPoint.id"
        :source="selectedAgent"
        :row="recoveryPoint"
        :initial-tab="recovery.view"
        @verification="verification[recoveryPoint.id] = $event"
        @close="recovery = null"
      />
    </template>
    <BackupPolicyDialog
      v-if="assignPolicies && info"
      :agent-id="selectedAgent"
      :config="info.overrides ?? {}"
      :policies="assignPolicies"
      :policy-id="info.policy?.id ?? null"
      :internal="info.storage.internal"
      :targets="targetOptions"
      @close="closeAssign"
      @saved="load"
    />
    <q-dialog
      :model-value="!!approval"
      :persistent="busy"
      @update:model-value="approval = null"
    >
      <q-card v-if="approval" class="q-pa-md" style="width: 540px">
        <h3 class="text-h6">
          {{
            approval.mode === "restore"
              ? "Authorize restore"
              : approval.mode === "pair"
                ? "Pair offline capture"
                : "Authorize offline capture"
          }}
        </h3>
        <p>
          <template v-if="approval.image"
            >Image {{ approval.image.id }}<br
          /></template>
          {{ approval.mode === "restore" ? "Source device" : "Device" }}
          {{ approval.agent }}
        </p>
        <q-select
          v-if="approval.mode === 'restore'"
          v-model="targetId"
          :options="
            targets.length
              ? targets
              : [{ label: approval.agent, value: approval.agent }]
          "
          emit-value
          map-options
          :loading="loadingTargets"
          outlined
          dense
          label="Target device"
          class="q-mb-sm"
        />
        <template
          v-if="approval.mode === 'restore' && isVolumes(approval.image)"
        >
          <q-select
            v-if="choices.length > 1"
            v-model="restoreVolume"
            :options="choices"
            option-value="mount"
            option-label="label"
            emit-value
            map-options
            outlined
            dense
            label="Restore"
            class="q-mb-sm"
          />
          <p>
            <template v-if="!choice.mount">{{
              approval.image.native.recovery
            }}</template>
            The target disk must be blank, hold at least
            {{ choice.min_size?.toLocaleString() }} bytes and use
            {{ choice.sector_size }}-byte logical sectors. Enter the target
            device UUID, the target disk ID and the size and sector size that
            <code
              >python3 ulrmm_image_recovery.py --identify restore --disk-id
              DISK_ID</code
            >
            reports for that disk.
          </p>
          <p v-if="choice.mount">
            The volume is written to the target disk as its only partition. Keep
            the original disk detached: the restored disk carries the same
            identifiers.
          </p>
          <p v-else-if="isVss(approval.image)">
            A system restore rebuilds the system disk only.
          </p>
          <p>
            The restore writes before the whole point is checked. Check all
            blocks first to find damage before anything is written.
          </p>
          <q-btn
            label="Check all blocks"
            dense
            flat
            no-caps
            class="q-mb-sm"
            :disable="busy"
            @click="recheck(approval.image)"
          />
        </template>
        <p
          v-else-if="
            approval.image?.native?.method && approval.mode === 'restore'
          "
        >
          {{ approval.image.native.recovery }}
          The recovery disk requires
          {{ approval.image.native.size?.toLocaleString() }} bytes with
          {{ approval.image.native.sector_size }}-byte logical sectors. Enter
          the authorized target device UUID and the ID of its intended recovery
          disk.
          <template v-if="isWindows(approval.image)">
            Also enter the size and sector size that
            <code>ulrmm_image_recovery.py --identify restore</code> reports for
            that disk. A smaller disk or another sector size is refused.
          </template>
          <template v-if="isMac(approval.image)">
            The approved disk is the disposable external Time Machine disk. Use
            the Mac's platform UUID from
            <code>ioreg -rd1 -c IOPlatformExpertDevice</code> and the external
            disk identifier you verified.
          </template>
        </p>
        <p v-else>
          Boot the offline recovery environment on
          {{
            approval.mode === "restore" ? "the target device" : "this device"
          }}. Select the disk's stable name under
          <code>/dev/disk/by-id</code> and enter the identifiers displayed by
          <code v-if="isLinuxOffline(approval.image)"
            >cat /sys/class/dmi/id/product_uuid</code
          >
          <code v-else
            >python3 ulrmm_image_recovery.py --identify
            {{ approval.mode === "restore" ? "restore" : "capture" }} --disk-id
            DISK_ID</code
          >.
        </p>
        <p v-if="approval.mode === 'pair' && info?.pairing">
          Issuing a new pairing revokes the previous pairing and its capture
          grants.
        </p>
        <q-input
          v-model="uuid"
          outlined
          dense
          label="Device UUID"
          class="q-mb-sm"
        />
        <q-input
          v-model="disk"
          outlined
          dense
          :label="
            approval.mode === 'restore' ? 'Target disk ID' : 'Source disk ID'
          "
        />
        <template
          v-if="approval.mode === 'restore' && needsTargetDisk(approval.image)"
        >
          <q-input
            v-model="targetSize"
            type="number"
            outlined
            dense
            label="Target disk size in bytes"
            class="q-mt-sm"
          />
          <q-select
            v-model="targetSector"
            :options="[512, 4096]"
            outlined
            dense
            label="Target logical sector size"
            class="q-mt-sm"
          />
        </template>
        <q-checkbox
          v-if="approval.mode === 'restore'"
          v-model="confirmed"
          :label="
            !isVolumes(approval.image)
              ? `I authorize overwriting ${disk || 'the selected disk'} on ${targetId} with this image.`
              : choice.mount
                ? `I authorize partitioning ${disk || 'the selected disk'} on ${targetId} and writing volume ${choice.mount} of this point to it.`
                : `I authorize partitioning ${disk || 'the selected disk'} on ${targetId} and writing this point to it.`
          "
        />
        <p v-if="message" role="alert">{{ message }}</p>
        <q-card-actions align="right"
          ><q-btn v-close-popup label="Cancel" flat :disable="busy" /><q-btn
            label="Issue access"
            color="primary"
            :loading="busy"
            :disable="
              !disk.trim() ||
              !uuid.trim() ||
              (approval.mode === 'restore' && !confirmed) ||
              (approval.mode === 'restore' &&
                needsTargetDisk(approval.image) &&
                (!targetSize || !targetSector))
            "
            @click="issue"
        /></q-card-actions>
      </q-card>
    </q-dialog>
    <q-dialog :model-value="!!grant" @update:model-value="grant = null">
      <q-card v-if="grant" class="q-pa-md" style="width: 540px">
        <h3 class="text-h6">
          {{
            grant.mode === "pair" ? "Capture pairing access" : "Recovery access"
          }}
        </h3>
        <p>
          Use this URL and token on the authorized recovery system. Access
          expires {{ formatDate(grant.expires_at) }}.
        </p>
        <q-input
          readonly
          outlined
          dense
          label="Transfer URL"
          :model-value="grant.url"
          class="q-mb-sm"
        />
        <q-input
          readonly
          outlined
          dense
          label="Transfer token"
          :model-value="grant.token"
        />
        <p>Network mode: {{ grant.network_mode }}</p>
        <p v-if="nativeCommand">
          Run <code>{{ nativeCommand }}</code> and supply the token via standard
          input.
        </p>
        <p v-if="grant.mode === 'restore' && grant.image?.native?.recovery">
          {{ grant.image.native.recovery }}
        </p>
        <p v-if="!nativeCommand">
          Run
          <code
            >python3 ulrmm_image_recovery.py
            {{ grant.mode === "pair" ? "--poll-url" : "--url" }} URL --disk-id
            DISK_ID --network-mode {{ grant.network_mode
            }}<template v-if="grant.network_mode === 'internal'">
              --interface wg0</template
            ><template
              v-if="grant.mode === 'restore' && !isVolumes(grant.image)"
            >
              --staging-dir STAGING_DIRECTORY</template
            ></code
          >
          and supply the token via the prompt or standard input.
        </p>
        <p v-if="grant.mode === 'restore' && isVolumes(grant.image)">
          The helper asks you to type
          <code>RESTORE {{ grant.claim }} {{ grant.disk }}</code> before it
          writes.
        </p>
        <q-card-actions align="right"
          ><q-btn v-close-popup label="Close" flat
        /></q-card-actions>
      </q-card>
    </q-dialog>
  </section>
</template>

<style scoped>
.imaging,
.section-stack {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  overflow-wrap: anywhere;
}
.imaging {
  container-type: inline-size;
  background: var(--rmm-bg);
}
.imaging > *,
.section-stack > * {
  min-width: 0;
}
.support-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
  gap: 16px;
  font-size: var(--rmm-fs-sm);
}
.support-grid > * {
  margin: 0;
  min-width: 0;
}
.support-grid p {
  margin: 8px 0;
}
.policy-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.policy-heading .rmm-card__title {
  white-space: normal;
}
.backup-tabs {
  border-bottom: 1px solid var(--rmm-border);
  color: var(--rmm-text-muted);
}
.backup-tabs :deep(.q-tab) {
  min-height: 42px;
}
.backup-tabs :deep(.q-tab__icon) {
  font-size: 18px;
  margin-right: 8px;
}
.backup-tabs :deep(.q-tab:focus-visible) {
  outline-offset: -2px;
}
@container (max-width:670px) {
  .wide,
  .backup-tabs :deep(.q-tab__icon) {
    display: none;
  }
  .backup-tabs :deep(.q-tab) {
    padding: 0 6px;
    min-width: 0;
    font-size: var(--rmm-fs-sm);
  }
}
@media (max-width: 599px) {
  .imaging {
    padding: 10px;
    gap: 12px;
  }
}
/* Tables keep their column headers for assistive technology in narrow panels. */
@container (max-width: 800px) {
  .imaging :deep(.backup-facts table) {
    display: block;
  }
  .imaging :deep(.backup-facts thead) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .imaging :deep(.backup-facts tbody) {
    display: grid;
    gap: 8px;
  }
  .imaging :deep(.backup-facts tbody tr) {
    display: grid;
    height: auto;
    border: 1px solid var(--rmm-border);
    border-radius: var(--rmm-radius-sm);
    padding: 8px;
  }
  .imaging :deep(.backup-facts tbody td) {
    display: grid;
    grid-template-columns: minmax(84px, 30%) minmax(0, 1fr);
    gap: 8px;
    align-items: center;
    height: auto;
    border: 0;
    padding: 4px;
    text-align: left;
  }
  .imaging :deep(.backup-facts .q-table tbody td[data-label]::before) {
    position: static;
    background: none;
    content: attr(data-label);
    font-weight: 600;
    color: var(--rmm-text-muted);
  }
  .imaging :deep(.backup-facts td > div) {
    grid-column: 2;
  }
}
.imaging-actions {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-top: 1px solid var(--rmm-border);
  background: var(--rmm-bg);
}

.imaging-actions p {
  flex: 1 1 180px;
  font-size: var(--rmm-fs-sm);
  margin: 0;
}
</style>
