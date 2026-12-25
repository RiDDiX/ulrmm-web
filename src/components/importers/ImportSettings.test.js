// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// @vitest-environment happy-dom

import { createApp, h } from "vue";
import { createStore } from "vuex";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as quasar from "quasar";
import * as api from "@/api/importers";
import { exportTableToCSV } from "@/utils/csv";
import { notifyError, notifySuccess } from "@/utils/notify";
import ImportSettings from "./ImportSettings.vue";

// Use the browser build (Node normally resolves Quasar's SSR entry).
vi.mock("quasar", () => import("quasar/dist/quasar.client.js"));
vi.mock("@/api/importers");
vi.mock("@/utils/csv", () => ({ exportTableToCSV: vi.fn() }));
vi.mock("@/utils/notify", async (original) => ({
  ...(await original()),
  notifyError: vi.fn(),
  notifySuccess: vi.fn(),
}));

const source = {
  id: 3,
  kind: "upstream",
  name: "old server",
  url: "https://api.example.com",
  parts: ["clients", "scripts"],
  push_plats: [],
  secrets_set: [],
  last_fetch: "t1",
  run: null,
};
const part = { total: 1, new_count: 1, new: ["A"] };
const plan = {
  clients: part,
  sites: part,
  scripts: part,
  devices: { without_site: 0 },
};
const row = {
  id: 9,
  username: "ann",
  parts: ["clients", "scripts"],
  activate: false,
  created_at: "t2",
  finished_at: null,
  error: "",
  added: 6,
  left_out: 1,
};
const running = {
  ...row,
  state: "running",
  progress: { part: "scripts", done: 5, total: 10, finished: ["clients"] },
  result: null,
};
const done = {
  ...row,
  state: "done",
  finished_at: "t3",
  progress: null,
  result: {
    clients: 2,
    sites: 3,
    scripts: 1,
    skipped: { scripts: [{ name: "S", reason: "too long" }] },
    skipped_total: { scripts: 1 },
  },
};

let app;
const text = () => document.body.textContent.replace(/\s+/g, " ");
const button = (label) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === label,
  );
const item = (start) =>
  [...document.querySelectorAll('.q-item[role="button"]')].find((i) =>
    i.textContent.trim().startsWith(start),
  );
const bar = () => document.querySelector('[role="progressbar"]');
const wait = (ms = 50) => vi.advanceTimersByTimeAsync(ms);
async function mount() {
  app = createApp(() => h(ImportSettings));
  app.use(quasar.Quasar, {
    components: Object.fromEntries(
      Object.entries(quasar).filter(([name]) => /^Q[A-Z]/.test(name)),
    ),
    directives: { ClosePopup: quasar.ClosePopup },
  });
  app.use(createStore({ getters: { formatDate: () => (v) => `<${v}>` } }));
  app.mount(document.body.appendChild(document.createElement("main")));
  await wait();
}

beforeEach(() => {
  vi.useFakeTimers();
  // canceling the opening slide rejects a promise nobody holds here
  vi.spyOn(Element.prototype, "animate").mockReturnValue({ cancel() {} });
  api.fetchSources.mockResolvedValue([{ ...source }]);
  api.fetchSource.mockResolvedValue({ ...source });
  api.fetchPlan.mockResolvedValue(plan);
  api.fetchImportedDevices.mockResolvedValue([]);
  api.fetchRuns.mockResolvedValue([]);
});
afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("follows an import and opens its report", async () => {
  await mount();
  api.runImport.mockResolvedValue({ run: 9 });
  api.fetchRun.mockResolvedValue(running);
  button("Import").click();
  await wait();
  expect(api.runImport).toHaveBeenCalledExactlyOnceWith(
    3,
    ["clients", "scripts"],
    false,
  );
  expect(text()).toContain("Part 2 of 2: scripts");
  expect(text()).toContain("5 of 10");
  expect(bar().getAttribute("aria-label")).toBe("Import from old server");
  expect(bar().getAttribute("aria-valuenow")).toBe("0.75");
  for (const label of ["cloud_downloadRead source", "Edit", "Delete"])
    expect(button(label).disabled).toBe(true);

  // the server is away for a moment
  api.fetchRun.mockRejectedValueOnce({ response: { status: 502 } });
  await wait(2000);
  expect(bar()).toBeTruthy();
  expect(text()).toContain("5 of 10");
  expect(text()).toContain("No answer from the server");
  await wait(2000);
  expect(text()).not.toContain("No answer from the server");
  api.fetchRun.mockResolvedValue(done);
  api.fetchRuns.mockResolvedValue([done]);
  await wait(2000);
  expect(notifySuccess).toHaveBeenCalledWith("Import finished");
  expect(bar()).toBeNull();
  expect(button("Delete").disabled).toBe(false);
  expect(text()).toContain("Last import, <t3>");
  expect(text()).toContain("Added 2 clients, 3 sites, 1 script.");
  expect(text()).toContain("Scripts: 1 left out");
  const polls = api.fetchRun.mock.calls.length;
  await wait(10000);
  expect(api.fetchRun.mock.calls.length).toBe(polls);

  button("downloadDownload report (CSV)").click();
  expect(exportTableToCSV.mock.calls[0][0].at(-1)).toMatchObject({
    name: "S",
    details: "too long",
  });
});

it("picks up an open import after a reload and says what a failed one did", async () => {
  api.fetchSources.mockResolvedValue([{ ...source, run: 9 }]);
  api.fetchRun.mockResolvedValue(running);
  await mount();
  expect(text()).toContain("Part 2 of 2: scripts");
  // it would be out of date before the import is through
  expect(api.fetchPlan).not.toHaveBeenCalled();
  const failed = {
    ...running,
    state: "failed",
    error: "unexpected error: KeyError",
    result: done.result,
  };
  api.fetchRun.mockResolvedValue(failed);
  api.fetchRuns.mockResolvedValue([failed]);
  await wait(2000);
  const said =
    "unexpected error: KeyError. Imported before that: clients, sites. A new import adds the rest.";
  expect(notifyError).toHaveBeenCalledWith(said);
  expect(text()).toContain(said);
  expect(text()).toContain("Added 2 clients, 3 sites.");
  expect(api.fetchPlan).toHaveBeenCalledTimes(1);
  expect(button("Import").disabled).toBe(false);
});

it("frees the page when the import was refused, unless one runs", async () => {
  await mount();
  api.runImport.mockRejectedValue({ response: { status: 409 } });
  button("Import").click();
  await wait();
  expect(api.fetchRun).not.toHaveBeenCalled();
  expect(button("Import").disabled).toBe(false);

  api.fetchSource.mockResolvedValue({ ...source, run: 9 });
  api.fetchRun.mockResolvedValue(running);
  button("Import").click();
  await wait();
  expect(bar()).toBeTruthy();
});

it("stops asking once the page is left", async () => {
  api.fetchSources.mockResolvedValue([{ ...source, run: 9 }]);
  api.fetchRun.mockResolvedValue(running);
  await mount();
  let answer;
  api.fetchRun.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await wait(2000);
  app.unmount();
  app = null;
  answer(done);
  await wait(10000);
  expect(api.fetchRun).toHaveBeenCalledTimes(2);
  expect(notifySuccess).not.toHaveBeenCalled();
});

it("loads the page again when the source went away under an import", async () => {
  api.fetchSources.mockResolvedValue([{ ...source, run: 9 }]);
  api.fetchRun.mockResolvedValue(running);
  await mount();
  api.fetchSources.mockResolvedValue([]);
  api.fetchRun.mockRejectedValue({ response: { status: 404 } });
  await wait(10000);
  expect(api.fetchRun).toHaveBeenCalledTimes(2);
  expect(text()).toContain("No source yet.");
});

it("lists the earlier imports and reads a report when it is opened", async () => {
  const older = {
    ...done,
    id: 4,
    created_at: "t0",
    finished_at: null,
    state: "cut_off",
    error: "The import was cut off.",
    added: 0,
    left_out: 0,
  };
  api.fetchRuns.mockResolvedValue([done, older]);
  await mount();
  expect(api.fetchRun).not.toHaveBeenCalled();
  item("Last import").click();
  expect(item("Last import").textContent).toContain("6 added, 1 left out");
  item("Import history (1 earlier)").click();
  api.fetchRun.mockResolvedValueOnce(done);
  await wait(500);
  expect(api.fetchRun).toHaveBeenCalledExactlyOnceWith(3, 9);
  api.fetchRun.mockRejectedValueOnce(new Error("offline"));
  item("<t0>").click();
  await wait(500);
  expect(api.fetchRun).toHaveBeenLastCalledWith(3, 4);
  expect(text()).toContain("The report could not be loaded.");
  api.fetchRun.mockResolvedValue({ ...older, result: null });
  button("Retry").click();
  await wait(500);
  expect(text()).toContain("The import was cut off. Nothing was imported.");
});
