<!-- SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid -->
<!-- SPDX-License-Identifier: FSL-1.1-ALv2 -->

<script setup>
import { computed, ref, onMounted, onBeforeUnmount, watch } from "vue";
import { useDialogPluginComponent, useQuasar } from "quasar";
import { endpoint } from "@/api/http";
import DialogHeader from "@/components/ui/DialogHeader.vue";
import { serverErrors, stepUpCall } from "@/components/vault/stepUp";
import { NO_VALUE } from "@/utils/format";
import { notifySuccess } from "@/utils/notify";
import { saveRecovery } from "./recovery";
import {
  providers,
  providerInputs,
  providerStatus,
  waves,
  rolloutRequest,
  waveSummary,
} from "./signing";

defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide } = useDialogPluginComponent(),
  $q = useQuasar(),
  api = endpoint("/imaging/signing");
const tab = ref("providers"),
  busy = ref(false),
  error = ref("");
const state = ref({ providers: [], artifacts: [], hosts: [], rollouts: [] });
const kind = ref(providers[0]),
  hardware = ref(false),
  keyPair = ref(false);
const config = ref({}),
  secrets = ref({}),
  pfx = ref(null),
  artifact = ref(null),
  tsa = ref(""),
  expires = ref(""),
  name = ref("");
const provider = ref(""),
  authority = ref(""),
  selected = ref([]),
  target = ref("");
const members = ref({ canary: [], group: [], fleet: [] }),
  soak = ref(3600),
  threshold = ref(5),
  watchdog = ref(300),
  optIn = ref(false);
const active = computed(() =>
  state.value.providers.filter((p) => !p.revoked && p.warning !== 0),
);
const roots = computed(() =>
  active.value.filter((p) => p.kind === "internal_pki"),
);
const ev = computed(() =>
  active.value.filter((p) => ["pkcs11_hsm", "local_pkcs12"].includes(p.kind)),
);
const signer = computed(() =>
  active.value.find((p) => p.id === provider.value),
);
const fields = computed(() =>
  providerInputs(kind.value, hardware.value, keyPair.value),
);
const labels = {
  device: "Worker device alias",
  product: "Hardware product ID",
  ev_provider: "EV signer",
  organization: "Organization ID",
  project: "Project slug",
  policy: "Signing policy slug",
  region: "Region code (e.g. weu)",
  profile: "Certificate profile",
  account: "Signing account",
  identity: "Signer identity",
  issuer: "Issuer URL",
  password: "Password",
  uri: "PKCS#11 URI",
  certificates: "PEM chain, leaf first",
  pin: "Token PIN",
  token: "API token",
  oidc: "Short-lived OIDC token",
  cosign_key: "Cosign key (PEM)",
  public_key: "Public key (PEM)",
  tenant: "Entra tenant ID",
  client: "Client ID",
  client_secret: "Client secret",
};
const multi = ["certificates", "cosign_key", "public_key"];
function resetCredentials() {
  config.value = {};
  secrets.value = {};
  pfx.value = null;
  expires.value = "";
  tsa.value = "";
}
watch([kind, keyPair, hardware], resetCredentials);
watch(target, () => {
  optIn.value = false;
  members.value = { canary: [], group: [], fleet: [] };
});
const label = (p) => (p?.id ? p.name + " · " + p.id.slice(0, 8) : "");
const dateTime = (value) =>
  value ? new Date(value).toLocaleString() : NO_VALUE;
const signed = computed(() =>
  state.value.artifacts
    .filter(
      (a) =>
        a.status === "signed" &&
        !a.test &&
        active.value.some((p) => p.id === a.provider),
    )
    .map((a) => ({ ...a, doc: JSON.parse(a.manifest) }))
    .filter(
      (a) =>
        ["pkcs7", "microsoft"].includes(a.doc.method) ||
        (a.doc.method === "manifest" && a.name.toLowerCase().endsWith(".zip")),
    ),
);
const selectedJob = computed(() =>
  signed.value.find((a) => a.id === target.value),
);
const hostOptions = computed(() =>
  state.value.hosts
    .filter(
      (h) =>
        h.sync === "ready" &&
        h.authority &&
        (selectedJob.value?.doc.method === "microsoft" ||
          h.authority === selectedJob.value?.provider) &&
        h.platform ===
          (selectedJob.value?.doc.method === "pkcs7" ? "linux" : "windows"),
    )
    .map((h) => ({
      label: h.name + " · " + h.arch + " · " + h.agent,
      value: h.agent,
    })),
);
const hostName = (id) =>
  state.value.hosts.find((h) => h.agent === id)?.name || id;
const providerName = (id) =>
  state.value.providers.find((p) => p.id === id)?.name || id;
function request(action, data = {}, options = {}) {
  return stepUpCall($q, (config) =>
    api.post("/" + action + "/", data, { ...config, ...options }),
  );
}
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await fn();
  } catch (e) {
    if (e.name !== "AbortError")
      error.value = e.response
        ? serverErrors(e).message
        : e.message || "Request failed.";
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  const reply = await request("status");
  if (!reply) return;
  state.value = reply;
  if (!roots.value.some((p) => p.id === authority.value))
    authority.value = roots.value[0]?.id || "";
  if (!signer.value) provider.value = active.value[0]?.id || "";
}
function load() {
  return run(refresh);
}
let timer;
onMounted(() => {
  load();
  timer = setInterval(() => {
    if (
      !error.value &&
      (tab.value === "rollouts" ||
        state.value.artifacts.some((a) =>
          ["processing", "queued", "pending"].includes(a.status),
        ))
    )
      load();
  }, 30000);
});
onBeforeUnmount(() => clearInterval(timer));
function action(op, payload, success, after) {
  return run(async () => {
    const result = await request(op, payload);
    if (result === null) return;
    after?.(result);
    notifySuccess(success);
    await refresh();
  });
}
function confirm(message, fn) {
  $q.dialog({
    title: "Code & Driver Signing",
    message,
    cancel: true,
    persistent: true,
  }).onOk(fn);
}
function download(op, name, payload) {
  return run(() => saveRecovery(name, (opts) => request(op, payload, opts)));
}
function fileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("Cannot read PKCS#12."));
    reader.readAsDataURL(file);
  });
}
function create() {
  run(async () => {
    const opts = {
      ...config.value,
      tsa: tsa.value.split(/\s+/).filter(Boolean),
    };
    if (expires.value) opts.expires = new Date(expires.value).toISOString();
    const credentials = { ...secrets.value };
    if (fields.value.kind === "local_pkcs12") {
      if (!pfx.value || pfx.value.size > 2 * 1024 * 1024)
        throw new Error("Choose a PKCS#12 file up to 2 MiB.");
      credentials.pfx = await fileText(pfx.value);
      credentials.password ??= "";
    }
    const result = await request("create", {
      kind: fields.value.kind,
      name: name.value.trim(),
      options: opts,
      credentials,
    });
    if (!result) return;
    provider.value = result.id;
    if (result.kind === "internal_pki") authority.value = result.id;
    name.value = "";
    resetCredentials();
    notifySuccess("Signing identity created.");
    await refresh();
  });
}
function submit(test) {
  const form = new FormData();
  form.set("provider", provider.value);
  form.set("authority", authority.value);
  if (artifact.value) form.set("file", artifact.value);
  confirm(
    "This " +
      (test ? "test " : "") +
      "request signs the selected input and can send it to the provider, incur charges or create a submission. Continue?",
    () =>
      action(test ? "test" : "sign", form, "Signing queued.", () => {
        artifact.value = null;
        tab.value = "artifacts";
      }),
  );
}
function enroll(remove) {
  const ids = [...selected.value];
  const ca = remove ? null : authority.value;
  confirm(
    (remove
      ? "Remove the managed certificates from "
      : "Assign this signing authority to ") +
      ids.length +
      " hosts?",
    () =>
      action(
        "trust",
        { provider: ca, agents: ids },
        "Trust policy saved.",
        () => (selected.value = []),
      ),
  );
}
function start() {
  try {
    const payload = rolloutRequest(
      target.value,
      members.value,
      soak.value,
      threshold.value,
      watchdog.value,
      optIn.value,
    );
    confirm(
      "Start " +
        selectedJob.value.name +
        " on " +
        payload.members.canary.length +
        " pilot hosts? The following waves advance automatically after the soak.",
      () =>
        action("rollout", payload, "Rollout scheduled.", () => {
          target.value = "";
        }),
    );
  } catch (e) {
    error.value = e.message;
  }
}
function progress(r, w) {
  const s = waveSummary(r.counts, w);
  return w + " · " + s.ok + " / " + s.total + " healthy · " + s.bad + " failed";
}
function hosts(r) {
  return waves.reduce((n, w) => n + waveSummary(r.counts, w).total, 0);
}
</script>

<template>
  <q-dialog ref="dialogRef" @hide="onDialogHide">
    <q-card class="signing column no-wrap" style="max-width: 96vw">
      <DialogHeader
        title="Code & Driver Signing"
        subtitle="Signing identities, artifact verification and controlled driver deployment"
      >
        <template #actions
          ><q-btn
            dense
            flat
            icon="refresh"
            aria-label="Refresh signing status"
            :loading="busy"
            @click="load"
        /></template>
      </DialogHeader>
      <q-tabs v-model="tab" align="left" dense no-caps active-color="primary">
        <q-tab name="providers" label="Providers" /><q-tab
          name="compare"
          label="Compare options"
        />
        <q-tab name="artifacts" label="Sign & verify" /><q-tab
          name="trust"
          label="Host trust"
        /><q-tab name="rollouts" label="Driver rollouts" /> </q-tabs
      ><q-separator />
      <q-banner v-if="error" dense class="bg-negative text-white">{{
        error
      }}</q-banner>
      <div class="col scroll q-pa-md">
        <section v-if="tab === 'providers'">
          <div class="text-subtitle1 text-weight-medium">
            Signing identities
          </div>
          <div v-if="!state.providers.length" class="q-my-md">
            Create an internal PKI first. It signs all release manifests,
            including those for external providers.
          </div>
          <q-markup-table v-else flat bordered dense class="q-mb-lg"
            ><thead>
              <tr>
                <th>Identity</th>
                <th>Status</th>
                <th>Expires</th>
                <th>Last test</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in state.providers" :key="p.id">
                <td>
                  {{ label(p) }}
                  <div class="text-caption">{{ p.kind }}</div>
                  <div v-if="p.options.tsa?.length" class="rmm-muted">
                    {{ p.options.tsa.join(" → ") }}
                  </div>
                </td>
                <td>
                  <q-badge :color="providerStatus(p)[0]">{{
                    providerStatus(p)[1]
                  }}</q-badge>
                </td>
                <td>{{ p.expires_at?.slice(0, 10) || NO_VALUE }}</td>
                <td class="wrap">{{ p.last_test || "Untested" }}</td>
                <td>
                  <template v-if="p.root"
                    ><q-btn
                      v-for="part in ['root', 'publisher', 'chain']"
                      :key="part"
                      flat
                      dense
                      no-caps
                      color="primary"
                      :label="part"
                      @click="
                        download(
                          'certificate',
                          part + (part === 'chain' ? '.pem' : '.cer'),
                          { provider: p.id, part },
                        )
                      "
                  /></template>
                  <template v-if="!p.revoked">
                    <q-btn
                      dense
                      flat
                      no-caps
                      label="Test signature"
                      @click="
                        provider = p.id;
                        tab = 'artifacts';
                      "
                    />
                    <q-btn
                      v-if="p.kind === 'internal_pki'"
                      dense
                      flat
                      no-caps
                      label="Rotate"
                      @click="
                        confirm(
                          'Replace the full chain and revoke the old signing identity immediately? Hosts will need the new trust chain and MOK enrollment.',
                          () =>
                            action(
                              'rotate',
                              { provider: p.id },
                              'Rotation started.',
                            ),
                        )
                      "
                    />
                    <q-btn
                      dense
                      flat
                      color="negative"
                      no-caps
                      label="Revoke"
                      @click="
                        confirm(
                          'Destroy stored credentials and withdraw managed trust for ' +
                            p.name +
                            '?',
                          () =>
                            action(
                              'revoke',
                              { provider: p.id },
                              'Identity revoked.',
                            ),
                        )
                      "
                    />
                  </template>
                </td>
              </tr></tbody
          ></q-markup-table>
          <q-form class="row q-col-gutter-md" @submit="create">
            <div class="col-12 text-subtitle1 text-weight-medium">
              New signing identity
            </div>
            <q-select
              v-model="kind"
              class="col-12 col-sm-6"
              outlined
              dense
              :options="providers"
              label="Provider"
            />
            <q-input
              v-model="name"
              class="col-12 col-sm-6"
              outlined
              dense
              maxlength="96"
              label="Display name"
              required
            />
            <div class="col-12 rmm-muted">{{ kind.hint }}</div>
            <q-toggle
              v-if="kind.value === 'local_pkcs12'"
              v-model="hardware"
              class="col-12"
              label="Use PKCS#11 / HSM instead of a PFX file"
            />
            <q-toggle
              v-if="kind.value === 'sigstore_cosign'"
              v-model="keyPair"
              class="col-12"
              label="Use a signing key pair"
            />
            <q-file
              v-if="fields.kind === 'local_pkcs12'"
              v-model="pfx"
              class="col-12 col-sm-6"
              dense
              outlined
              accept=".pfx,.p12"
              label="PKCS#12 file"
            />
            <template v-for="key in fields.fields" :key="key">
              <q-select
                v-if="key === 'ev_provider'"
                v-model="config[key]"
                :options="ev"
                emit-value
                map-options
                option-value="id"
                :option-label="label"
                dense
                outlined
                class="col-12 col-sm-6"
                :label="labels[key]"
              />
              <q-input
                v-else
                v-model="config[key]"
                dense
                outlined
                class="col-12 col-sm-6"
                :label="labels[key]"
                required
              />
            </template>
            <q-input
              v-for="key in fields.secrets"
              :key="key"
              v-model="secrets[key]"
              dense
              outlined
              class="col-12 col-sm-6"
              autocomplete="new-password"
              spellcheck="false"
              :type="multi.includes(key) ? 'textarea' : 'password'"
              :label="labels[key]"
              :required="key !== 'password'"
            />
            <q-input
              v-if="kind.tsa"
              v-model="tsa"
              dense
              outlined
              class="col-12 col-sm-6"
              label="RFC 3161 · approved HTTPS URLs in fallback order"
              hint="Separate with spaces. Leave blank for offline signing, except Azure."
            />
            <q-input
              v-if="
                ![
                  'internal_pki',
                  'local_pkcs12',
                  'pkcs11_hsm',
                  'certum_oss',
                ].includes(fields.kind)
              "
              v-model="expires"
              class="col-12 col-sm-6"
              outlined
              dense
              stack-label
              type="datetime-local"
              label="Credential expiry · local time"
            />
            <div class="col-12">
              <q-btn
                no-caps
                color="primary"
                type="submit"
                :disable="busy || !name.trim()"
                label="Create identity"
              />
            </div>
          </q-form>
        </section>
        <section v-else-if="tab === 'compare'">
          <q-markup-table flat bordered dense
            ><thead>
              <tr>
                <th
                  v-for="name in [
                    'Provider',
                    'Cost / license',
                    'User mode',
                    'Windows kernel + Secure Boot',
                    'Linux MOK / ISO',
                    'SmartScreen reputation',
                    'Requirements and setup',
                  ]"
                  :key="name"
                >
                  {{ name }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in providers" :key="p.value">
                <td
                  v-for="f in [
                    'label',
                    'cost',
                    'user',
                    'kernel',
                    'linux',
                    'reputation',
                    'hint',
                  ]"
                  :key="f"
                  class="wrap"
                >
                  {{ p[f] }}
                </td>
              </tr>
            </tbody></q-markup-table
          >
          <p class="q-mt-md">
            SmartScreen can still warn about a signed application. Use Microsoft
            Hardware Dev Center for production Windows kernel drivers. Azure
            Artifact Signing covers user mode only.
          </p>
        </section>
        <section v-else-if="tab === 'artifacts'">
          <div class="row q-col-gutter-md">
            <q-select
              v-model="provider"
              class="col-12 col-md-4"
              dense
              outlined
              :options="active"
              option-value="id"
              emit-value
              map-options
              :option-label="label"
              label="Signing identity"
            />
            <q-select
              v-if="signer?.kind !== 'internal_pki'"
              v-model="authority"
              class="col-12 col-md-4"
              dense
              outlined
              :options="roots"
              option-value="id"
              emit-value
              map-options
              :option-label="label"
              label="Manifest authority"
            />
            <q-file
              v-model="artifact"
              class="col-12 col-md-4"
              dense
              outlined
              clearable
              label="Input file · up to 512 MiB"
            />
            <div class="col-12">
              Internal PKI can sign a random challenge. For other tests select a
              compatible file. Test artifacts cannot enter a rollout.
            </div>
            <div class="col-12 q-gutter-sm">
              <q-btn
                color="primary"
                no-caps
                label="Sign artifact"
                :disable="busy || !provider || !authority || !artifact"
                @click="submit(false)"
              />
              <q-btn
                outline
                no-caps
                label="Test signature"
                :disable="
                  busy ||
                  !provider ||
                  !authority ||
                  (!artifact && signer?.kind !== 'internal_pki')
                "
                @click="submit(true)"
              />
            </div>
          </div>
          <q-markup-table flat bordered dense class="q-mt-lg"
            ><thead>
              <tr>
                <th>Artifact</th>
                <th>Signer</th>
                <th>Status</th>
                <th>Verification & downloads</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in state.artifacts" :key="a.id">
                <td>
                  {{ a.name }}
                  <q-badge v-if="a.test" color="grey">Test</q-badge>
                  <div class="text-caption">
                    {{ dateTime(a.created_at) }}
                  </div>
                </td>
                <td>{{ providerName(a.provider) }}</td>
                <td class="wrap">
                  {{ a.status }} {{ a.detail }}
                  <div v-if="a.submission">Submission {{ a.submission }}</div>
                </td>
                <td>
                  <template v-if="a.status === 'signed'">
                    <div class="text-caption wrap">
                      {{ JSON.parse(a.manifest).method }} ·
                      {{ JSON.parse(a.manifest).sha256 }}
                    </div>
                    <q-btn
                      dense
                      flat
                      no-caps
                      label="Verify"
                      @click="
                        action(
                          'verify',
                          { artifact: a.id },
                          'Verification passed.',
                        )
                      "
                    />
                    <q-btn
                      dense
                      flat
                      no-caps
                      label="Download"
                      @click="
                        download('download', JSON.parse(a.manifest).file, {
                          artifact: a.id,
                        })
                      "
                    />
                    <q-btn
                      dense
                      flat
                      no-caps
                      label="Manifest"
                      @click="
                        download('proof', 'manifest.json', { artifact: a.id })
                      "
                    />
                    <q-btn
                      v-if="JSON.parse(a.manifest).bundle_sha256"
                      dense
                      flat
                      no-caps
                      label="Cosign bundle"
                      @click="
                        download('bundle', 'cosign.bundle', { artifact: a.id })
                      "
                    />
                  </template>
                </td>
              </tr></tbody
          ></q-markup-table>
        </section>
        <section v-else-if="tab === 'trust'">
          <div class="row items-center q-gutter-sm">
            <q-select
              v-model="authority"
              dense
              outlined
              class="col-12 col-md-4"
              :options="roots"
              emit-value
              map-options
              :option-label="label"
              option-value="id"
              label="Managed authority"
            />
            <q-btn
              no-caps
              color="primary"
              label="Assign trust"
              :disable="!selected.length || !authority || busy"
              @click="enroll(false)"
            />
            <q-btn
              no-caps
              outline
              color="negative"
              label="Remove trust"
              :disable="!selected.length || busy"
              @click="enroll(true)"
            />
          </div>
          <p v-if="authority" class="wrap q-mt-md">
            Root SHA-256 · {{ roots.find((r) => r.id === authority)?.root
            }}<br />Publisher SHA-256 ·
            {{ roots.find((r) => r.id === authority)?.publisher }}
          </p>
          <q-expansion-item label="Linux MOK enrollment" icon="info">
            <p class="q-pa-md">
              Download publisher.cer and verify its DER SHA-256 against the
              publisher fingerprint. Check
              <code>mokutil --test-key publisher.cer</code>. If needed, run
              <code>sudo mokutil --import publisher.cer</code> locally and
              confirm enrollment in MokManager on your next planned reboot.
              Firmware removal also requires local approval.
            </p>
          </q-expansion-item>
          <q-markup-table dense flat bordered
            ><thead>
              <tr>
                <th>Host</th>
                <th>Platform</th>
                <th>Secure Boot</th>
                <th>Test signing</th>
                <th>MOK</th>
                <th>Trust sync</th>
                <th>CBT and module</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="h in state.hosts" :key="h.agent">
                <td>
                  <q-checkbox
                    v-model="selected"
                    dense
                    :val="h.agent"
                    :label="h.name"
                  />
                  <div class="text-caption">{{ h.agent }}</div>
                </td>
                <td>{{ h.platform }} / {{ h.arch }}</td>
                <td>{{ h.secure_boot || NO_VALUE }}</td>
                <td>{{ h.testsigning || NO_VALUE }}</td>
                <td>{{ h.mok || NO_VALUE }}</td>
                <td class="wrap">
                  {{ providerName(h.authority) || "Unassigned" }} · {{ h.sync }}
                  <div v-if="h.root" class="text-caption">
                    Root {{ h.root }}
                  </div>
                  <div v-if="h.publisher" class="text-caption">
                    Publisher {{ h.publisher }}
                  </div>
                </td>
                <td class="wrap">
                  {{ h.cbt }} {{ h.module }}
                  <div class="text-negative">{{ h.diagnostic }}</div>
                </td>
                <td>{{ dateTime(h.seen) }}</td>
              </tr>
            </tbody></q-markup-table
          >
          <p v-if="!state.hosts.length" class="q-my-md">
            Registered agents appear after their first sealed trust check.
          </p>
        </section>
        <section v-else>
          <div class="row q-col-gutter-md">
            <q-select
              v-model="target"
              class="col-12"
              dense
              outlined
              emit-value
              map-options
              option-value="id"
              :options="signed"
              :option-label="
                (a) => (a?.doc ? label(a) + ' · ' + a.doc.method : '')
              "
              label="Signed driver package"
            />
            <q-select
              v-for="wave in waves"
              :key="wave"
              v-model="members[wave]"
              class="col-12 col-md-4"
              dense
              outlined
              multiple
              use-chips
              emit-value
              map-options
              :disable="!target"
              :label="wave + ' hosts'"
              :options="hostOptions"
            />
            <q-input
              v-model.number="soak"
              class="col-12 col-md-4"
              outlined
              dense
              type="number"
              label="Soak per wave (seconds)"
            />
            <q-input
              v-model.number="threshold"
              class="col-12 col-md-4"
              outlined
              dense
              type="number"
              label="Pause above (%)"
            />
            <q-input
              v-model.number="watchdog"
              class="col-12 col-md-4"
              outlined
              dense
              type="number"
              label="Watchdog (seconds)"
            />
            <div class="col-12">
              Any pilot failure pauses deployment. Group and fleet rates include
              failures, blocked activations, timeouts and rollbacks.
            </div>
            <q-checkbox
              v-if="selectedJob?.doc.method === 'manifest'"
              v-model="optIn"
              class="col-12"
              label="Allow private test-signed Windows drivers on these hosts only. Requires existing test signing and Secure Boot off."
            />
            <div class="col-12">
              <q-btn
                color="primary"
                no-caps
                label="Start canary"
                :disable="
                  busy ||
                  !selectedJob ||
                  !members.canary.length ||
                  (selectedJob?.doc.method === 'manifest' && !optIn)
                "
                @click="start"
              />
            </div>
          </div>
          <q-separator class="q-my-md" />
          <div v-for="r in state.rollouts" :key="r.id" class="q-mb-lg">
            <div class="row items-center q-gutter-sm">
              <strong>{{
                state.artifacts.find((a) => a.id === r.artifact)?.name ||
                r.artifact
              }}</strong>
              <q-badge :color="r.paused ? 'negative' : 'primary'">{{
                r.paused ? "Paused" : r.wave
              }}</q-badge>
              <span>{{ r.reason }}</span
              ><q-space />
              <q-btn
                v-if="!r.paused && r.wave !== 'done'"
                flat
                dense
                color="negative"
                label="Pause"
                @click="
                  confirm('Pause further activations?', () =>
                    action('pause', { rollout: r.id }, 'Rollout paused.'),
                  )
                "
              />
            </div>
            <div class="text-caption">
              {{ r.id }} · Soak {{ r.soak }} s · Threshold {{ r.threshold }}% ·
              Watchdog {{ r.watchdog }} s
            </div>
            <div class="row q-col-gutter-md q-my-sm">
              <div v-for="w in waves" :key="w" class="col-12 col-md-4">
                {{ progress(r, w) }}
                <q-linear-progress
                  :value="
                    waveSummary(r.counts, w).ok /
                    Math.max(1, waveSummary(r.counts, w).total)
                  "
                  class="q-mt-xs"
                  rounded
                />
              </div>
            </div>
            <q-expansion-item
              dense
              label="Activation and rollback history"
              :default-opened="r.paused"
            >
              <div v-if="r.items.length < hosts(r)" class="text-caption">
                Showing {{ r.items.length }} of {{ hosts(r) }} hosts
              </div>
              <q-markup-table dense flat
                ><thead>
                  <tr>
                    <th>Host</th>
                    <th>Wave</th>
                    <th>Result</th>
                    <th>Detail</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in r.items" :key="item.id">
                    <td>{{ hostName(item.host__agent__agent_id) }}</td>
                    <td>{{ item.wave }}</td>
                    <td
                      :class="{ 'text-negative': item.status === 'rollback' }"
                    >
                      {{ item.status }}
                    </td>
                    <td class="wrap">{{ item.detail }}</td>
                    <td>{{ dateTime(item.updated_at) }}</td>
                  </tr>
                </tbody></q-markup-table
              >
            </q-expansion-item>
          </div>
        </section>
      </div>
    </q-card>
  </q-dialog>
</template>
<style scoped>
.signing {
  width: 1240px;
  height: 84vh;
}
.signing :deep(th),
.signing :deep(td) {
  text-align: left;
}
.signing :deep(th) {
  white-space: normal;
}
.signing :deep(td.wrap),
.wrap {
  white-space: normal;
  overflow-wrap: anywhere;
  min-width: 130px;
}
</style>
