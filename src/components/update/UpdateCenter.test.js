// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createRenderer, proxyRefs, ssrContextKey } from "vue";
import UpdateCenter from "./UpdateCenter.vue";

const api = vi.hoisted(() => ({ fetchServerUpdate: vi.fn() }));
vi.mock("@/api/server", () => api);
vi.mock("@/utils/notify", () => ({ notifyError: vi.fn() }));
vi.mock("@/components/vault/stepUp", () => ({ withStepUp: vi.fn() }));
vi.mock("./AgentFleetCard.vue", () => ({ default: {} }));
vi.mock("./UpdateSources.vue", () => ({ default: {} }));
vi.mock("./UpdateStepper.vue", () => ({ default: {} }));
vi.mock("quasar", async (original) => ({
  ...(await original()),
  useQuasar: () => ({}),
}));

let app;
// installed version, version on the branch, newest signed release
async function open(current, branch, signed) {
  const newer = (branch === current ? [] : [branch]).map((version) => ({
    version,
    items: [],
  }));
  const pending = { current, next: branch, releases: newer };
  api.fetchServerUpdate.mockResolvedValue({
    current_version: current,
    pending: { server: pending, web: pending },
    state: { state: "idle" },
  });
  let vm;
  const { createApp } = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
  });
  app = createApp({
    setup() {
      vm = proxyRefs(UpdateCenter.setup({}, { emit() {}, expose() {} }));
      return () => null;
    },
  });
  app.provide(ssrContextKey, {});
  app.mount({});
  await vi.waitFor(() => expect(vm.info).toBeTruthy());
  vm.sources = signed ? { data: { latest: signed } } : null;
  return [
    vm.nextVersion,
    vm.installLabel,
    vm.releases.map((r) => r.version),
    vm.unreleased,
  ];
}

beforeEach(() => vi.stubGlobal("window", globalThis));
afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

const OLD = "1.22.12.2026";
const NEW = "1.23.12.2026";
it.each([
  [
    "branch ahead of the release",
    OLD,
    NEW,
    OLD,
    OLD,
    `Reinstall v${OLD}`,
    [],
    NEW,
  ],
  ["release published", OLD, NEW, NEW, NEW, `Install v${NEW}`, [NEW], ""],
  ["nothing new", NEW, NEW, NEW, NEW, `Reinstall v${NEW}`, [], ""],
  ["installed is newer", NEW, NEW, OLD, OLD, `Install v${OLD}`, [], ""],
  ["sources still load", OLD, NEW, "", NEW, `Install v${NEW}`, [NEW], ""],
])("%s", async (_name, current, branch, signed, next, label, notes, soon) => {
  expect(await open(current, branch, signed)).toEqual([
    next,
    label,
    notes,
    soon,
  ]);
});
