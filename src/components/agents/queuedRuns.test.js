// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// @vitest-environment happy-dom

import { createApp, h, nextTick } from "vue";
import { createStore } from "vuex";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as quasar from "quasar";
import {
  fetchAgentHistory,
  runBulkAction,
  fetchAgents,
  runScript,
  sendAgentCommand,
} from "@/api/agents";
import {
  closePendingAction,
  deletePendingAction,
  fetchAgentPendingActions,
  fetchPendingActions,
} from "@/api/logs";
import { fetchScripts } from "@/api/scripts";
import { notifySuccess } from "@/utils/notify";
import SendCommand from "@/components/modals/agents/SendCommand.vue";
import RunScript from "@/components/modals/agents/RunScript.vue";
import BulkAction from "@/components/modals/agents/BulkAction.vue";
import BulkReview from "@/components/modals/agents/BulkReview.vue";
import PendingActions from "@/components/logs/PendingActions.vue";
import ActionsCard from "@/components/agents/summary/ActionsCard.vue";
import HistoryTab from "@/components/agents/HistoryTab.vue";

// Use the browser build (Node normally resolves Quasar's SSR entry).
vi.mock("quasar", () => import("quasar/dist/quasar.client.js"));
vi.mock("@/api/agents", () => ({
  fetchAgentHistory: vi.fn(),
  fetchAgents: vi.fn(async () => []),
  runBulkAction: vi.fn(),
  runScript: vi.fn(),
  sendAgentCommand: vi.fn(),
}));
vi.mock("@/api/logs", () => ({
  closePendingAction: vi.fn(),
  deletePendingAction: vi.fn(),
  fetchAgentPendingActions: vi.fn(),
  fetchPendingActions: vi.fn(),
}));
vi.mock("@/api/scripts", () => ({ fetchScripts: vi.fn() }));
vi.mock("@/api/packages", () => ({ fetchPackages: vi.fn(async () => []) }));
vi.mock("@/api/groups", () => ({
  fetchGroupAgents: vi.fn(async () => []),
  fetchGroups: vi.fn(async () => []),
}));
vi.mock("@/api/clients", () => ({ fetchClients: vi.fn(async () => []) }));
vi.mock("@/api/core", () => ({
  fetchCustomFields: vi.fn(async () => []),
  fetchURLActions: vi.fn(async () => []),
}));
// pulls in the code editor
vi.mock("@/components/scripts/ScriptFormModal.vue", () => ({ default: {} }));
vi.mock("@/utils/notify", () => ({
  notifyError: vi.fn(),
  notifyInfo: vi.fn(),
  notifySuccess: vi.fn(),
}));

const EXPIRES = "2026-12-30T10:00:00Z";
const offline = {
  agent_id: "a1",
  hostname: "NOTEBOOK",
  plat: "linux",
  status: "offline",
};
const online = { ...offline, status: "online" };
const script = {
  id: 7,
  name: "Clean temp",
  script_type: "userdefined",
  shell: "shell",
  category: null,
  default_timeout: 90,
  args: [],
  env_vars: [],
  variables: [],
  supported_platforms: [],
};

let app;
let confirm;
const text = () => document.body.textContent.replace(/\s+/g, " ");
const button = (label) =>
  [...document.querySelectorAll("button")].find(
    (b) => b.textContent.trim() === label,
  );
const queueToggle = () => document.querySelector(".q-toggle");
async function settle() {
  for (let i = 0; i < 8; i++) {
    await new Promise((done) => setTimeout(done, 0));
    await nextTick();
  }
}
const type = (label, value) => {
  const input = document.querySelector(`input[aria-label="${label}"]`);
  input.value = value;
  input.dispatchEvent(new Event("input"));
};

// no opening step and no layout to measure in this environment
const inPlace = {
  QDialog: {
    name: "QDialog",
    setup:
      (_, { slots }) =>
      () =>
        h("div", slots.default()),
  },
  QTable: {
    name: "QTable",
    inheritAttrs: false,
    setup:
      (_, { attrs, slots }) =>
      () =>
        h(
          quasar.QTable,
          { ...attrs, virtualScroll: false, "virtual-scroll": false },
          slots,
        ),
  },
};

async function mount(component, props = {}) {
  app = createApp(() => h(component, props));
  app.use(quasar.Quasar, {
    components: {
      ...Object.fromEntries(
        Object.entries(quasar).filter(([name]) => /^Q[A-Z]/.test(name)),
      ),
      ...inPlace,
    },
    directives: { ClosePopup: quasar.ClosePopup },
  });
  app.use(
    createStore({
      state: {
        selectedRow: "a1",
        tabHeight: "300px",
        hosted: false,
        server_scripts_enabled: true,
        showCommunityScripts: false,
        run_cmd_placeholder_text: {},
        agents: [],
      },
      getters: { formatDate: () => (v) => `<${v}>` },
      actions: { refreshDashboard: vi.fn() },
    }),
  );
  app.config.globalProperties.$q.dialog = ({ message }) => ({
    onOk: (fn) => (confirm = { fn, message }),
  });
  app.mount(document.body.appendChild(document.createElement("main")));
  await settle();
}

beforeEach(() => {
  fetchScripts.mockResolvedValue([script]);
});
afterEach(() => {
  app?.unmount();
  app = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe("Send command", () => {
  it("queues for an offline device with the default expiry", async () => {
    sendAgentCommand.mockResolvedValue({ queued: 5, message: "Queued" });
    await mount(SendCommand, { agent: offline });
    expect(text()).toContain("Runs once when the device is online");
    expect(text()).toContain("7 days");
    expect(text()).not.toContain("Stream Output");
    type("Command", "id");
    await nextTick();
    button("Queue").click();
    await settle();
    expect(sendAgentCommand).toHaveBeenCalledExactlyOnceWith("a1", {
      shell: "/bin/bash",
      cmd: "id",
      timeout: 30,
      custom_shell: null,
      run_as_user: false,
      queue: true,
      expires_minutes: 10080,
    });
    expect(notifySuccess).toHaveBeenCalledWith("Queued");
  });

  it("sends no queue keys to an online device, even after a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendAgentCommand.mockRejectedValue(new Error("Unable to contact"));
    await mount(SendCommand, { agent: online });
    expect(text()).toContain("Stream Output");
    type("Command", "id");
    await nextTick();
    button("Send").click();
    await settle();
    expect(sendAgentCommand).toHaveBeenCalledTimes(1);
    const body = sendAgentCommand.mock.lastCall[1];
    expect(body).not.toHaveProperty("queue");
    expect(body).not.toHaveProperty("expires_minutes");
    expect(button("Send")).toBeTruthy();
    expect(button("Queue")).toBeUndefined();
  });
});

describe("Run script", () => {
  it("queues with the output in the history and never on the server", async () => {
    runScript.mockResolvedValue({ queued: 6, message: "Queued" });
    await mount(RunScript, { agent: online, script: 7 });
    const onServer = [...document.querySelectorAll(".q-checkbox")].find((c) =>
      c.textContent.includes("Run on server"),
    );
    onServer.click();
    await nextTick();
    queueToggle().click();
    await settle();
    expect(text()).not.toContain("Run on server");
    expect(text()).not.toContain("Wait for output");
    expect(text()).toContain("The output is saved to the agent's history.");
    button("Queue").click();
    await settle();
    expect(runScript).toHaveBeenCalledTimes(1);
    expect(runScript.mock.lastCall[1]).toMatchObject({
      script: 7,
      timeout: 90,
      output: "forget",
      run_on_server: false,
      queue: true,
      expires_minutes: 10080,
    });
    expect(notifySuccess).toHaveBeenCalledWith("Queued");
  });

  it("refuses a timeout above one hour only when queued", async () => {
    fetchScripts.mockResolvedValue([{ ...script, default_timeout: 7200 }]);
    runScript.mockResolvedValue("ok");
    await mount(RunScript, { agent: offline, script: 7 });
    button("Queue").click();
    await settle();
    expect(runScript).not.toHaveBeenCalled();
    expect(text()).toContain("Maximum is 3600 seconds for a queued run");
    queueToggle().click();
    await settle();
    button("Run").click();
    await settle();
    expect(runScript).toHaveBeenCalledTimes(1);
    expect(runScript.mock.lastCall[1]).toMatchObject({
      output: "wait",
      timeout: 7200,
    });
    expect(runScript.mock.lastCall[1]).not.toHaveProperty("queue");
  });
});

describe("Bulk run", () => {
  const review = (props) =>
    mount(BulkReview, {
      agents: [offline],
      mode: "command",
      label: "Run command on 1 agents",
      ...props,
    });
  const run = () => button("Run command on 1 agents");

  it("reviews offline devices as skipped without the option", async () => {
    await review({});
    expect(text()).toContain("nothing runs later on check-in");
    expect(run().disabled).toBe(true);
  });

  it("reviews offline devices as waiting with the option", async () => {
    await review({ queued: true });
    expect(text()).toContain(
      "Offline devices run it once when they are back, until it expires.",
    );
    expect(text()).not.toContain("Nothing can be sent");
    expect(run().disabled).toBe(false);
  });

  it("sends the option and the expiry", async () => {
    fetchAgents.mockResolvedValue([offline]);
    runBulkAction.mockResolvedValue("queued");
    await mount(BulkAction, { mode: "command", initialAgents: [offline] });
    expect(text()).toContain("Runs one command on every targeted agent that");
    type("Command", "id");
    queueToggle().click();
    await settle();
    expect(text()).toContain("on offline ones when they are back");
    button("Reviewarrow_forward").click();
    await settle();
    expect(text()).toContain("expires after 7 days");
    run().click();
    await settle();
    expect(runBulkAction.mock.lastCall[0]).toMatchObject({
      mode: "command",
      cmd: "id",
      queue_offline: true,
      expires_minutes: 10080,
    });
  });

  it("offers no queue for other modes", async () => {
    await mount(BulkAction, { mode: "patch", initialAgents: [offline] });
    expect(queueToggle()).toBeNull();
  });
});

const run = (id, status, extra = {}) => ({
  id,
  agent_id: "a1",
  hostname: "NOTEBOOK",
  client: "C",
  site: "S",
  action_type: "runcmd",
  status,
  description: "Command (/bin/bash)",
  command: `echo ${status}`,
  entry_time: `2026-12-2${id}T10:00:00Z`,
  expires_at: EXPIRES,
  details: { username: "admin" },
  ...extra,
});
const open = [run(1, "pending"), run(2, "sent")];
const finished = [
  run(3, "completed"),
  run(4, "failed", { details: { reason: "The script was deleted." } }),
  run(5, "expired", { command: null }),
  run(6, "unknown"),
];

describe("Pending actions", () => {
  const rowOf = (needle) =>
    [...document.querySelectorAll("tbody tr")].find((r) =>
      r.textContent.includes(needle),
    );
  async function menuItem(needle) {
    rowOf(needle).querySelector("button").click();
    await settle();
    return document.querySelector(".q-menu .q-item");
  }

  beforeEach(() => {
    fetchPendingActions.mockImplementation(async (params) =>
      params.status === "open" ? open : [...open, ...finished],
    );
  });

  it("loads finished rows on request and names every state", async () => {
    await mount(PendingActions);
    expect(fetchPendingActions).toHaveBeenLastCalledWith({ status: "open" });
    expect(text()).toContain("2 shown");
    expect(text()).toContain(`When online, until <${EXPIRES}>`);
    expect(text()).toContain("Sent, waiting for the result");
    expect(text()).toContain("echo pending");
    button("visibilityShow finished").click();
    await settle();
    expect(fetchPendingActions).toHaveBeenLastCalledWith({});
    expect(text()).toContain("6 shown");
    for (const label of ["Completed", "Not run", "Expired", "Unknown"])
      expect(text()).toContain(label);
    expect(rowOf("echo completed").textContent).toContain(
      "See the History tab",
    );
    expect(rowOf("Not run").textContent).toContain("The script was deleted.");
  });

  it("asks for one device with the same filter", async () => {
    fetchAgentPendingActions.mockResolvedValue(open);
    await mount(PendingActions, { agent: offline });
    expect(fetchAgentPendingActions).toHaveBeenCalledWith("a1", {
      params: { status: "open" },
    });
  });

  it("reloads after a refused cancel", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    deletePendingAction.mockRejectedValue(new Error("already sent"));
    await mount(PendingActions);
    (await menuItem("echo pending")).click();
    await settle();
    expect(confirm.message).toContain("When online, until");
    await confirm.fn();
    expect(deletePendingAction).toHaveBeenCalledWith(1);
    expect(fetchPendingActions).toHaveBeenCalledTimes(2);
  });

  it("closes a sent run without the promise to stop it", async () => {
    await mount(PendingActions);
    const item = await menuItem("echo sent");
    expect(item.textContent).toContain("Stop waiting");
    item.click();
    await settle();
    expect(confirm.message).toContain("does not stop it on the device");
    await confirm.fn();
    expect(closePendingAction).toHaveBeenCalledWith(2);
    expect(deletePendingAction).not.toHaveBeenCalled();
  });

  it("offers no cancel for a finished run", async () => {
    await mount(PendingActions);
    button("visibilityShow finished").click();
    await settle();
    const item = await menuItem("echo unknown");
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.textContent).toContain("Already sent, no result");
  });
});

describe("Device page", () => {
  it("lists sent runs as pending and names other endings", async () => {
    fetchAgentPendingActions.mockResolvedValue([...open, ...finished]);
    const onCount = vi.fn();
    await mount(ActionsCard, { agentId: "a1", onCount });
    expect(onCount).toHaveBeenCalledWith(2);
    const lists = [...document.querySelectorAll(".actions-list")];
    expect(lists[0].querySelectorAll(".actions-list__row")).toHaveLength(2);
    expect(lists[1].textContent).toContain("Finished");
    expect(lists[1].textContent).toContain("· Expired");
    expect(lists[1].textContent).not.toContain("· Completed");
  });

  it("shows queued runs without a result in the history", async () => {
    const row = { type: "cmd_run", command: "id", results: null, time: "t" };
    fetchAgentHistory.mockResolvedValue([
      { ...row, id: 1, queued_status: "unknown" },
      { ...row, id: 2, queued_status: "sent" },
      { ...row, id: 3, queued_status: null },
      { ...row, id: 4, queued_status: "completed", results: "uid=0" },
    ]);
    await mount(HistoryTab);
    for (const label of [
      "Unknown, the device sent no result",
      "Waiting for the result",
      "No output",
      "Output received",
    ])
      expect(text()).toContain(label);
  });
});
