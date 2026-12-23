<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { openURL, useQuasar } from "quasar";
import { useStore } from "vuex";
import { endpoint } from "@/api/http";
import { fetchAgents } from "@/api/agents";
import { durationText, fmtBytes, NO_VALUE } from "@/utils/format";
import { isWebUrl } from "@/utils/helpers";
import { notifySuccess } from "@/utils/notify";
import { serverErrors, stepUpCall } from "@/components/vault/stepUp";
import {
  activeJob,
  artifactJob,
  jobColor,
  jobText,
  recoveryRequest,
  saveRecovery,
  skippedPercent,
  timeLeft,
} from "./recovery";
import { verificationSummary } from "./backupOverview";
import BackupScreenshot from "./BackupScreenshot.vue";
import BackupStorage from "./BackupStorage.vue";

const props = defineProps({
  row: { type: Object, required: true },
  source: { type: String, required: true },
  initialTab: { type: String, default: "files" },
});
const emit = defineEmits(["close", "verification"]);
const $q = useQuasar(),
  store = useStore(),
  api = endpoint("/imaging/recovery");
const date = store.getters.formatDate;
const show = ref(false),
  tab = ref("files"),
  busy = ref(false),
  error = ref(""),
  notice = ref(""),
  stale = ref(""),
  expires = ref(""),
  left = ref("");
const parts = ref([]),
  partition = ref(0),
  path = ref(""),
  query = ref(""),
  entries = ref([]),
  selected = ref([]),
  truncated = ref(false);
const nodes = ref([]),
  expanded = ref(["/"]);
const preview = ref(null);
const jobs = ref([]),
  profiles = ref([]),
  format = ref("qcow2"),
  push = ref(false);
const drivers = ref([]),
  pair = ref(null),
  step = ref(1);
const targets = ref([]),
  target = ref(""),
  directory = ref(""),
  conflict = ref("skip");
const form = reactive({
  device: "",
  mac: "",
  group: 0,
  unattended: false,
  confirm: "",
  delta: true,
  full_fallback: false,
  universal: false,
  windows_volume: "",
  root_partition: 0,
  efi_partition: 0,
  drivers: [],
  services: "",
  devices: "",
  pin: "",
  max_uses: 1,
  ttl: 3600,
});
const upload = reactive({ name: "", version: "", tags: "", package: null });
const folder = computed(
  () => selected.value.length !== 1 || selected.value[0].directory,
);
const columns = [
  { name: "path", label: "Name", align: "left", field: "path", sortable: true },
  {
    name: "size",
    label: "Size",
    field: "size",
    sortable: true,
    format: (v, r) => (r.directory ? NO_VALUE : fmtBytes(v)),
  },
  {
    name: "mtime",
    label: "Modified",
    field: "mtime",
    sortable: true,
    format: (v) => (v ? date(new Date(v * 1000).toISOString()) : NO_VALUE),
  },
  {
    name: "permissions",
    label: "Permissions",
    field: "permissions",
    align: "left",
  },
  { name: "owner", label: "UID / GID", field: (r) => r.uid + " / " + r.gid },
];
const working = computed(() => jobs.value.some(activeJob));
let controller = new AbortController(),
  timer,
  expiry,
  again,
  asked = 0,
  generation = 0;
function reset() {
  generation++;
  asked++;
  controller.abort();
  controller = new AbortController();
  clearTimeout(timer);
  clearInterval(expiry);
  parts.value = [];
  nodes.value = [];
  expanded.value = ["/"];
  entries.value = [];
  jobs.value = [];
  preview.value = null;
  profiles.value = [];
  selected.value = [];
  pair.value = null;
  push.value = false;
  path.value = query.value = "";
  error.value = notice.value = stale.value = "";
  expires.value = left.value = "";
  partition.value = 0;
  step.value = 1;
  busy.value = false;
  form.confirm = "";
  form.unattended = false;
  upload.package = null;
}
onBeforeUnmount(closeSession);

function fail(e) {
  if (e.response?.status === 423) reset();
  error.value = e.response ? serverErrors(e).message : e.message;
}
async function run(action) {
  if (busy.value) return;
  const epoch = generation;
  busy.value = true;
  error.value = notice.value = "";
  try {
    await action();
  } catch (e) {
    if (e.name === "AbortError" || epoch !== generation) return;
    fail(e);
  } finally {
    if (generation === epoch) busy.value = false;
  }
}
async function request(action, data = {}, config = {}, prompt = true) {
  const url = action.startsWith("/")
    ? action
    : "/" + props.row.id + "/" + action + "/";
  const { signal } = controller;
  const send = async (opts) => {
    try {
      return await api.post(url, data, {
        ...opts,
        ...config,
        signal,
      });
    } catch (e) {
      const body = e.response?.data;
      if (body instanceof Blob || body instanceof ReadableStream) {
        const text = await new Response(body).text();
        try {
          e.response.data = JSON.parse(text);
        } catch {
          e.response.data = text;
        }
      }
      throw e;
    }
  };
  return prompt ? stepUpCall($q, send) : send({ silent: true });
}
async function refresh(prompt = true) {
  clearTimeout(timer);
  const turn = ++asked;
  let delay = 30000;
  try {
    const data = await request("jobs", {}, {}, prompt);
    // a later request or a reset replaces this answer
    if (!data || !show.value || turn !== asked) return;
    delay = 5000;
    stale.value = "";
    jobs.value = data.jobs;
    if (props.initialTab === "preview" && preview.value === null)
      preview.value =
        jobs.value.find((job) => job.action === "boot" && !job.scheduled)?.id ??
        false;
    if (props.row.storage_v2?.mode !== "zk")
      emit("verification", verificationSummary(data.jobs));
    profiles.value = data.profiles;
  } finally {
    if (turn === asked && show.value && working.value)
      timer = setTimeout(poll, delay);
  }
}
// outside run(), so it neither blocks an action nor clears its message
async function poll() {
  const answer = refresh(false);
  const turn = asked;
  try {
    await answer;
  } catch (e) {
    if (turn !== asked) return;
    if (e.response?.status === 423) fail(e);
    else stale.value = serverErrors(e).message;
  }
}
function folders(items) {
  return items
    .filter((entry) => entry.directory)
    .map((entry) => ({
      id: entry.path,
      label: entry.path.split("/").pop(),
      icon: "folder",
      lazy: true,
    }));
}
// 409 while the server builds the file index: information with a retry
async function list(body, retry) {
  try {
    return await request("list", body);
  } catch (e) {
    if (e.response?.status !== 409) throw e;
    notice.value = serverErrors(e).message;
    again = retry;
    return null;
  }
}
function expand({ node, done, fail }) {
  if (busy.value) {
    fail();
    return;
  }
  run(async () => {
    try {
      const data = await list(
        { partition: partition.value, path: node.id },
        () => browse(path.value, query.value),
      );
      if (data) done(folders(data.entries));
      else fail();
    } catch (e) {
      fail();
      throw e;
    }
  });
}
async function browse(next = "", search = "") {
  const data = await list(
    { partition: partition.value, path: next, search },
    () => browse(next, search),
  );
  if (!data) return;
  path.value = next;
  query.value = search;
  if (!next && !search)
    nodes.value = [
      {
        id: "/",
        label: "Root",
        icon: "folder_open",
        children: folders(data.entries),
      },
    ];
  entries.value = data.entries;
  truncated.value = data.truncated;
  selected.value = [];
}
async function loadFiles() {
  if (!parts.value.length) {
    const volumes = await request("partitions");
    if (!volumes) return;
    parts.value = volumes.map((p, i) => ({
      label: p.name + " · " + fmtBytes(p.size),
      value: i,
    }));
  }
  await browse();
}
async function loadDrivers() {
  const data = await stepUpCall($q, (config) =>
    api.get("/drivers/", { ...config, signal: controller.signal }),
  );
  if (data) drivers.value = data;
}
function activate(name) {
  tab.value = name;
  run(async () => {
    if (name === "center") await loadDrivers();
    // closing must know of an active job before it locks the key
    if (name !== "files" || expires.value) await refresh();
    if (name === "files") await loadFiles();
  });
}
onMounted(() => {
  show.value = true;
  activate(props.initialTab === "preview" ? "verify" : props.initialTab);
});
function closeSession() {
  // an active job reads with this session, which then ends by its time limit
  const owned = !working.value && expires.value && props.row.key;
  reset();
  controller.abort();
  if (owned)
    endpoint("/imaging")
      .post("/keys/" + owned + "/lock/", {}, { silent: true })
      .catch(() => {
        $q.notify({
          type: "negative",
          message: "Key lock could not be confirmed. Check the key session.",
        });
      });
}
// another unlock replaces the open session on the server and keeps the view
function session(value) {
  const extend = Boolean(value && expires.value);
  if (!extend) reset();
  if (!value) return;
  const end = Date.parse(value);
  clearInterval(expiry);
  expires.value = date(value);
  left.value = timeLeft(end, Date.now());
  expiry = setInterval(() => {
    if (Date.now() < end) {
      left.value = timeLeft(end, Date.now());
      return;
    }
    reset();
    error.value = "The key session ended. Unlock to continue.";
  }, 1000);
  if (extend) return;
  activate(tab.value);
}
function selection() {
  return {
    partition: partition.value,
    paths: selected.value.map((v) => v.path),
  };
}
function download(name, action, body, headers = {}) {
  run(() =>
    saveRecovery(name, (config) =>
      request(action, body, { ...config, headers, timeout: 0 }),
    ),
  );
}
// the browser fetches the file itself, so a large export never sits in memory
function fetchArtifact(job) {
  run(async () => {
    const link = await request("link", { job: job.id });
    if (!link) return;
    if (!isWebUrl(link.url)) throw new Error("not a download link");
    openURL(link.url);
  });
}
async function chooseTarget() {
  target.value = props.source;
  targets.value = [{ label: "Source agent", value: props.source }];
  push.value = true;
  const devices = await fetchAgents({ detail: false });
  targets.value.push(
    ...devices
      .filter((d) => d.agent_id !== props.source)
      .map((d) => ({
        label: d.effective_name + " · " + d.client + " / " + d.site,
        value: d.agent_id,
      })),
  );
}
function start(action, body = {}) {
  run(async () => {
    const job = await request(action, body);
    if (!job) return;
    push.value = false;
    tab.value = "verify";
    notifySuccess("Recovery job queued");
    jobs.value = [job, ...jobs.value];
    try {
      await refresh();
    } catch (e) {
      // a scrub runs with a locked key, the job list needs an open one
      if (action !== "scrub" || e.response?.status !== 423) throw e;
      reset();
      notice.value =
        "The scrub is queued. Unlock the backup key to see its result.";
      again = refresh;
    }
  });
}
function create() {
  run(async () => {
    const result = await request("profile", recoveryRequest(form));
    if (!result) return;
    pair.value = result;
    form.confirm = "";
    await refresh();
  });
}
function deleteExport(job) {
  $q.dialog({
    title: "Delete decrypted export?",
    message:
      "This removes " +
      (job.action === "export"
        ? "the " + job.result.format.toUpperCase() + " file"
        : job.result.name) +
      " from the server and stops its download. The backup stays available.",
    cancel: true,
    ok: { label: "Delete export", color: "negative" },
  }).onOk(() => {
    run(async () => {
      if ((await request("delete_export", { job: job.id })) === null) return;
      notifySuccess("Export deleted");
      await refresh();
    });
  });
}
function revoke(id) {
  run(async () => {
    if ((await request("revoke", { profile: id })) === null) return;
    if (pair.value?.id === id) pair.value = null;
    await refresh();
  });
}
function media(kind, extension) {
  const { id, token } = pair.value;
  download(
    "ulrmm-recovery." + extension,
    "/media/" + id + "/" + kind + "/",
    {},
    { "X-Recovery-Token": token, "X-Recovery-MAC": form.mac },
  );
}
function addDriver() {
  run(async () => {
    const body = new FormData();
    for (const [key, value] of Object.entries(upload)) body.append(key, value);
    if (!(await request("/drivers/", body))) return;
    upload.package = null;
    notifySuccess("Driver bundle stored");
    await loadDrivers();
  });
}
</script>
<template>
  <q-dialog v-model="show" @hide="emit('close')">
    <q-card class="recovery-card" style="max-width: 96vw">
      <q-card-section class="row items-center q-pb-sm">
        <div>
          <div class="text-h6">Backup recovery</div>
          <div class="text-caption">{{ row.id }}</div>
        </div>
        <q-space />
        <span v-if="expires" class="text-caption"
          >Unlocked until {{ expires }} · {{ left }} left</span
        >
        <BackupStorage
          v-if="row.storage_v2?.mode === 'zk'"
          kind="point"
          :row="row"
          :unlocked="expires && expires + ' · ' + left + ' left'"
          @session="session"
        />
        <q-btn
          v-close-popup
          flat
          round
          icon="close"
          aria-label="Close recovery"
        />
      </q-card-section>
      <q-card-section
        v-if="expires && working"
        role="status"
        class="q-py-none text-caption"
        >A job is active: if you close this window, the key stays unlocked until
        its time limit.</q-card-section
      >
      <q-tabs
        :model-value="tab"
        align="left"
        dense
        no-caps
        active-color="primary"
        @update:model-value="activate"
      >
        <q-tab
          name="files"
          label="File browser"
          icon="folder_open"
          :disable="busy"
        />
        <q-tab
          name="verify"
          label="Verification & export"
          icon="fact_check"
          :disable="busy"
        />
        <q-tab
          name="center"
          label="Recovery Center"
          icon="album"
          :disable="busy"
        />
      </q-tabs>
      <q-linear-progress v-if="busy" indeterminate /><q-separator v-else />
      <q-card-section
        v-if="error && !push"
        role="alert"
        class="text-negative"
        >{{ error }}</q-card-section
      >
      <q-card-section v-if="notice" role="status" class="row items-center">
        <q-icon name="hourglass_top" class="q-mr-sm" />{{ notice }}
        <q-btn
          flat
          dense
          no-caps
          color="primary"
          icon="refresh"
          label="Try again"
          class="q-ml-sm"
          :disable="busy"
          @click="run(again)"
        />
      </q-card-section>
      <q-card-section v-if="tab === 'files'">
        <div class="row items-center q-gutter-sm file-filters">
          <q-select
            v-model="partition"
            class="col"
            outlined
            dense
            emit-value
            map-options
            :options="parts"
            label="Partition"
            :disable="busy"
            @update:model-value="
              entries = [];
              nodes = [];
              expanded = ['/'];
              selected = [];
              run(() => browse());
            "
          />
          <q-input
            v-model="query"
            class="col"
            dense
            outlined
            label="Search this folder and descendants"
            :disable="busy"
            @keyup.enter="run(() => browse(path, query))"
          >
            <template #append
              ><q-btn
                flat
                dense
                round
                icon="search"
                aria-label="Search"
                @click="run(() => browse(path, query))"
            /></template>
          </q-input>
        </div>
        <div class="row items-center q-my-md">
          <q-breadcrumbs class="col" active-color="primary">
            <q-breadcrumbs-el
              icon="folder"
              label="Root"
              @click="run(() => browse())"
            />
            <q-breadcrumbs-el
              v-for="(segment, i) in path.split('/').filter(Boolean)"
              :key="i"
              :label="segment"
              @click="
                run(() =>
                  browse(
                    path
                      .split('/')
                      .slice(0, i + 1)
                      .join('/'),
                  ),
                )
              "
            />
          </q-breadcrumbs>
          <q-btn
            flat
            no-caps
            icon="download"
            :disable="busy || !selected.length"
            :label="folder ? 'Download tar.gz' : 'Download file'"
            @click="start('download', { ...selection(), archive: folder })"
          />
          <q-btn
            color="primary"
            no-caps
            icon="send"
            :disable="busy || !selected.length"
            label="Restore to agent"
            @click="run(chooseTarget)"
          />
        </div>
        <div class="row q-col-gutter-md">
          <aside
            v-if="nodes.length"
            class="col-12 col-sm-3 folder-tree"
            aria-label="Folders"
          >
            <q-tree
              :key="partition"
              :nodes="nodes"
              node-key="id"
              :selected="path || '/'"
              dense
              :expanded="expanded"
              @update:expanded="expanded = $event"
              selected-color="primary"
              @lazy-load="expand"
              @update:selected="
                (id) => id && run(() => browse(id === '/' ? '' : id))
              "
            />
          </aside>
          <div class="col" style="min-width: 0">
            <q-table
              v-model:selected="selected"
              row-key="path"
              flat
              bordered
              dense
              selection="multiple"
              :columns="columns"
              :rows="entries"
              :pagination="{ rowsPerPage: 15 }"
              :loading="busy"
              no-data-label="No entries in this view"
            >
              <template #body-cell-path="cell">
                <q-td :props="cell">
                  <q-btn
                    v-if="cell.row.directory"
                    flat
                    no-caps
                    dense
                    color="primary"
                    icon="folder"
                    :label="cell.value"
                    @click="run(() => browse(cell.value))"
                  />
                  <span v-else
                    ><q-icon name="description" class="q-mr-sm" />{{
                      cell.value
                    }}</span
                  >
                </q-td>
              </template>
            </q-table>
          </div>
        </div>
        <p v-if="truncated" role="status">
          Showing the first 2,000 entries. Narrow the search.
        </p>
        <q-dialog v-model="push">
          <q-card style="width: 520px">
            <q-card-section class="q-gutter-md">
              <div class="text-h6">
                Restore {{ selected.length }} selected items
              </div>
              <q-select
                v-model="target"
                emit-value
                map-options
                outlined
                dense
                label="Target agent in the same client"
                :options="targets"
              />
              <q-select
                v-model="conflict"
                outlined
                dense
                label="Existing files"
                :options="['skip', 'rename', 'overwrite', 'custom_target_dir']"
              />
              <q-input
                v-model="directory"
                outlined
                dense
                label="Absolute destination directory"
                hint="Leave blank for a private folder in the agent’s temporary directory."
              />
              <p v-if="conflict === 'overwrite'" class="text-negative">
                Matching destination files will be replaced.
              </p>
              <p v-if="conflict === 'custom_target_dir'">
                Existing files in this folder are skipped.
              </p>
            </q-card-section>
            <q-card-section
              v-if="error"
              role="alert"
              class="q-pt-none text-negative"
              >{{ error }}</q-card-section
            >
            <q-card-actions align="right">
              <q-btn v-close-popup flat no-caps label="Cancel" />
              <q-btn
                no-caps
                color="primary"
                label="Queue restore"
                :disable="
                  busy ||
                  !target ||
                  (conflict === 'custom_target_dir' && !directory)
                "
                @click="
                  start('push', { ...selection(), directory, conflict, target })
                "
              />
            </q-card-actions>
          </q-card>
        </q-dialog>
      </q-card-section>
      <q-card-section v-else-if="tab === 'verify'">
        <div class="row q-gutter-sm items-center">
          <q-btn
            no-caps
            outline
            color="primary"
            label="Scrub blocks"
            icon="verified_user"
            :disable="busy"
            @click="start('scrub')"
          />
          <q-btn
            no-caps
            outline
            color="primary"
            label="Verify boot"
            :disable="busy"
            @click="start('boot')"
          />
          <q-space />
          <q-select
            v-model="format"
            :options="['raw', 'qcow2', 'vhdx', 'vmdk']"
            dense
            outlined
            label="Format"
            style="width: 120px"
          />
          <q-btn
            no-caps
            color="primary"
            label="Export disk"
            :disable="busy"
            @click="start('export', { format })"
          />
          <q-btn
            dense
            round
            flat
            icon="refresh"
            aria-label="Refresh jobs"
            :disable="busy"
            @click="run(() => refresh())"
          />
        </div>
        <p class="text-caption q-mt-md">
          Verify boot starts this point in a virtual machine without a network.
          It works for disk images and live backups of Linux and Windows. A
          login prompt or boot marker on the serial console confirms startup, on
          Windows the answer to the power button. Disk exports are decrypted.
          Delete them as soon as the import is complete.
        </p>
        <p v-if="stale" role="status">
          The job status is out of date and is read again every 30 seconds:
          {{ stale }}
        </p>
        <q-list bordered separator>
          <q-item v-if="!jobs.length"
            ><q-item-section>No current recovery jobs</q-item-section></q-item
          >
          <q-item v-for="j in jobs" :key="j.id" class="q-py-md">
            <q-item-section>
              <div class="row items-center q-gutter-sm">
                <strong class="text-capitalize"
                  >{{ j.action }} {{ j.result.format }}</strong
                >
                <span v-if="j.result.name"
                  >{{ j.result.name }} · {{ fmtBytes(j.result.size) }}</span
                >
                <q-badge :color="jobColor(j)">{{
                  j.status.replaceAll("_", " ")
                }}</q-badge>
                <q-spinner v-if="activeJob(j)" size="1em" />
                <span class="text-caption">{{ date(j.created_at) }}</span>
                <q-space />
                <q-btn
                  v-if="artifactJob(j)"
                  flat
                  no-caps
                  color="primary"
                  icon="download"
                  :label="j.action === 'export' ? 'Download disk' : 'Download'"
                  @click="fetchArtifact(j)"
                />
                <q-btn
                  v-if="artifactJob(j)"
                  flat
                  no-caps
                  color="negative"
                  icon="delete"
                  label="Delete export"
                  :disable="busy"
                  @click="deleteExport(j)"
                />
              </div>
              <div class="text-caption" v-if="artifactJob(j)">
                Expires {{ date(j.expires_at) }}
              </div>
              <div
                v-if="jobText(j)"
                :class="{ 'text-negative': jobColor(j) === 'negative' }"
              >
                {{ jobText(j) }}
              </div>
              <div v-if="j.result.blocks">
                {{ j.result.blocks }} blocks
                <span v-if="j.status === 'structure_only'"
                  >· Locked key. Authentication tags have not been
                  verified.</span
                >
              </div>
              <div v-if="j.result.boot_duration_ms != null">
                {{ j.result.firmware }} · {{ j.result.boot_duration_ms }} ms
                <span v-if="j.result.stage"> · {{ j.result.stage }}</span>
                <span v-if="j.result.exit_code != null">
                  · exit {{ j.result.exit_code }}</span
                >
              </div>
              <div v-if="j.result.duration_seconds">
                {{
                  [
                    j.result.firmware,
                    j.result.controller,
                    j.result.accelerator,
                    durationText(j.result.duration_seconds),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                }}
              </div>
              <button
                v-if="j.result.screenshot"
                class="evidence"
                type="button"
                aria-label="Preview QEMU boot screenshot"
                @click="preview = j.id"
              >
                <img
                  :src="'data:image/png;base64,' + j.result.screenshot"
                  alt="QEMU console"
                />
                <q-icon name="zoom_in" size="20px" />
              </button>
              <BackupScreenshot
                v-if="j.result.screenshot"
                :open="preview === j.id"
                :title="'QEMU boot · ' + date(j.created_at)"
                :shot="j.result.screenshot"
                @close="preview = false"
              />
              <q-expansion-item
                v-if="j.result.log"
                dense
                label="Serial boot evidence"
              >
                <pre>{{ j.result.log }}</pre>
              </q-expansion-item>
              <q-expansion-item
                v-if="j.result.proxmox"
                dense
                label="VM configuration and import"
              >
                <div>
                  {{ j.result.firmware }} · {{ fmtBytes(j.result.size) }} ·
                  {{ j.result.sector_size }} B sectors
                </div>
                <div v-for="p in j.result.partitions" :key="p.offset">
                  {{ p.name }} · {{ fmtBytes(p.size) }} at {{ p.offset }}
                </div>
                <pre>{{ j.result.proxmox }}</pre>
                <p>{{ j.result.vmware }}</p>
              </q-expansion-item>
              <div
                v-if="
                  j.action === 'restore' && j.result.blocks_compared != null
                "
              >
                <q-linear-progress
                  v-if="j.result.blocks_compared"
                  class="q-my-sm"
                  size="8px"
                  :value="
                    j.result.blocks_matched_skipped / j.result.blocks_compared
                  "
                />
                <strong
                  >{{ skippedPercent(j.result) }} ·
                  {{ fmtBytes(j.result.bytes_written_saved) }} saved</strong
                >
                <div>
                  {{ j.result.blocks_compared }} compared ·
                  {{ j.result.blocks_matched_skipped }} matched ·
                  {{ j.result.blocks_written }} written ·
                  {{ j.result.restore_duration_ms }} ms
                </div>
              </div>
              <div v-if="j.action === 'push' && j.result.files_written != null">
                {{ j.result.files_written }} files written ·
                {{ j.result.files_skipped }} skipped
                <template v-if="j.result.attributes_skipped">
                  · {{ j.result.attributes_skipped }} extended attributes not
                  supported by the target folder</template
                >
              </div>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
      <q-card-section v-else>
        <q-stepper
          :vertical="$q.screen.lt.sm"
          v-model="step"
          flat
          bordered
          color="primary"
          header-nav
        >
          <q-step :name="1" title="Target and mode" icon="storage">
            <div class="row q-gutter-md">
              <q-input
                v-model.trim="form.device"
                class="col"
                outlined
                dense
                label="Offline target device"
                hint="Example /dev/vda or \\.\PhysicalDrive0"
              />
              <q-input
                v-model.trim="form.mac"
                outlined
                dense
                class="col"
                label="Host MAC (optional)"
              />
              <q-input
                v-model.number="form.group"
                type="number"
                outlined
                dense
                label="Device group ID (0 for any)"
                min="0"
              />
            </div>
            <div class="row q-mt-md">
              <q-checkbox v-model="form.delta" label="Rapid delta restore" />
              <q-checkbox
                v-model="form.full_fallback"
                label="Allow full write on a new or larger target"
              />
              <q-checkbox
                v-model="form.unattended"
                label="Unattended restore"
              />
            </div>
            <p class="text-caption">
              Delta compares 2 MiB blocks. A smaller target or a different
              logical sector size is refused. See Verification &amp; export for
              measured savings.
            </p>
            <div v-if="form.unattended">
              <p class="text-negative">
                Unattended mode overwrites the specified device without a local
                prompt. Bind this profile to a MAC address or device group.
              </p>
              <q-input
                v-model="form.confirm"
                dense
                outlined
                label="Type the backup ID shown above to confirm"
              />
            </div>
            <q-stepper-navigation
              ><q-btn
                no-caps
                color="primary"
                label="Hardware options"
                @click="step = 2"
            /></q-stepper-navigation>
          </q-step>
          <q-step :name="2" title="Universal restore" icon="memory">
            <q-toggle
              v-model="form.universal"
              label="Repair the restored OS for different hardware"
            />
            <div v-if="form.universal" class="q-gutter-md q-my-sm">
              <div class="text-subtitle2">Linux</div>
              <div class="row q-gutter-md">
                <q-input
                  v-model.number="form.root_partition"
                  type="number"
                  min="0"
                  class="col"
                  outlined
                  dense
                  label="Root partition number"
                />
                <q-input
                  v-model.number="form.efi_partition"
                  type="number"
                  min="0"
                  class="col"
                  outlined
                  dense
                  label="EFI partition number (UEFI)"
                />
              </div>
              <q-input
                v-model="form.devices"
                outlined
                dense
                type="textarea"
                rows="2"
                label="UUID and PARTUUID changes"
                hint="One mapping per line, old ID = new ID"
              />
              <div class="text-subtitle2">Windows PE</div>
              <div class="row q-gutter-md">
                <q-input
                  v-model.trim="form.windows_volume"
                  dense
                  outlined
                  label="Offline drive (e.g. D:)"
                />
                <q-input
                  v-model="form.services"
                  class="col"
                  dense
                  outlined
                  label="Boot-start services, comma separated"
                />
              </div>
              <q-select
                v-model="form.drivers"
                dense
                outlined
                label="Driver packages"
                multiple
                emit-value
                map-options
                use-chips
                :options="
                  drivers.map((d) => ({
                    label: d.name + ' ' + d.version + ' · ' + d.tags.join(', '),
                    value: d.id,
                  }))
                "
              />
            </div>
            <q-stepper-navigation
              ><q-btn
                no-caps
                color="primary"
                label="Pairing and media"
                @click="step = 3"
            /></q-stepper-navigation>
          </q-step>
          <q-step :name="3" title="Pairing and media" icon="vpn_key">
            <div class="row q-gutter-md">
              <q-input
                v-model.trim="form.pin"
                dense
                outlined
                class="col"
                label="TLS leaf certificate SHA-256"
              />
              <q-input
                v-model.number="form.ttl"
                dense
                outlined
                type="number"
                min="30"
                max="86400"
                label="Lifetime (seconds)"
              />
              <q-input
                v-model.number="form.max_uses"
                dense
                outlined
                type="number"
                min="1"
                max="1000"
                label="Max uses"
              />
            </div>
            <p class="q-mt-sm">
              The lifetime covers boot and the entire restore. Keep tokens and
              downloaded media private. An iPXE download consumes one use and
              requires the host MAC for a scoped profile.
            </p>
            <q-btn
              no-caps
              color="primary"
              label="Create profile"
              :loading="busy"
              :disable="
                form.unattended &&
                (form.confirm !== row.id ||
                  !form.device ||
                  (!form.mac && !form.group))
              "
              @click="create"
            />
            <div v-if="pair" class="q-mt-md">
              <div>{{ pair.server }} · Expires {{ date(pair.expires_at) }}</div>
              <q-input
                :model-value="pair.token"
                readonly
                outlined
                dense
                label="Pairing token (visible until closed)"
                class="q-my-sm"
              />
              <q-btn
                flat
                no-caps
                icon="album"
                label="Linux live ISO"
                :disable="busy"
                @click="media('linux', 'iso')"
              />
              <q-btn
                flat
                no-caps
                icon="folder_zip"
                label="WinPE ADK bundle"
                :disable="busy"
                @click="media('winpe', 'zip')"
              />
              <q-btn
                flat
                no-caps
                icon="settings_ethernet"
                label="iPXE script"
                :disable="busy"
                @click="media('ipxe', 'ipxe')"
              />
            </div>
          </q-step>
        </q-stepper>
        <q-expansion-item
          icon="developer_board"
          label="Driver repository"
          class="q-mt-sm"
        >
          <div class="row q-gutter-sm items-center">
            <q-input
              v-model="upload.name"
              class="col"
              outlined
              dense
              label="Name"
            />
            <q-input
              v-model="upload.version"
              class="col"
              outlined
              dense
              label="Version"
            />
            <q-input
              v-model="upload.tags"
              class="col"
              outlined
              dense
              label="Tags, comma separated"
            />
            <q-file
              v-model="upload.package"
              class="col"
              dense
              outlined
              accept=".zip"
              label="ZIP with INF files"
            />
            <q-btn
              label="Upload"
              color="primary"
              no-caps
              :disable="
                busy ||
                !upload.package ||
                !upload.name ||
                !upload.version ||
                !upload.tags
              "
              @click="addDriver"
            />
          </div>
          <q-list separator>
            <q-item v-for="d in drivers" :key="d.id"
              ><q-item-section>
                <q-item-label
                  >{{ d.name }} {{ d.version }} ·
                  {{ d.tags.join(", ") }}</q-item-label
                >
                <q-item-label caption>SHA-256 {{ d.digest }}</q-item-label>
              </q-item-section></q-item
            >
          </q-list>
        </q-expansion-item>
        <q-separator />
        <div class="row items-center q-my-sm">
          <div class="text-subtitle1">Recovery profiles</div>
          <q-space /><q-btn
            round
            flat
            dense
            icon="refresh"
            aria-label="Refresh profiles"
            :disable="busy"
            @click="run(() => refresh())"
          />
        </div>
        <q-list bordered separator>
          <q-item v-if="!profiles.length"
            ><q-item-section>No pairing tokens issued</q-item-section></q-item
          >
          <q-item v-for="p in profiles" :key="p.id">
            <q-item-section>
              <q-item-label
                >{{ p.mac || (p.group ? "Group " + p.group : "Token only") }} ·
                {{ p.uses }} / {{ p.max_uses }} uses ·
                {{ p.revoked ? "Revoked" : date(p.expires_at) }}</q-item-label
              >
              <q-item-label caption>{{ p.id }}</q-item-label>
            </q-item-section>
            <q-item-section side
              ><q-btn
                flat
                no-caps
                color="negative"
                label="Revoke"
                :disable="busy || p.revoked"
                @click="revoke(p.id)"
            /></q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>
<style scoped>
.recovery-card {
  width: 1050px;
  overflow-wrap: anywhere;
}
.folder-tree {
  max-height: 520px;
  overflow: auto;
  overflow-wrap: anywhere;
}
.evidence {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  width: fit-content;
  color: var(--rmm-accent-text);
  background: var(--rmm-surface-2);
  border: 1px solid var(--rmm-border);
  border-radius: var(--rmm-radius-sm);
  padding: 6px;
  margin-top: 12px;
  cursor: zoom-in;
}
.evidence img {
  width: 160px;
  max-width: calc(100% - 28px);
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 270px;
  overflow: auto;
}
@media (max-width: 599px) {
  .file-filters > .col,
  .recovery-card .q-stepper .row > .col {
    flex-basis: 100%;
  }
}
</style>
