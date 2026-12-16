// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// @vitest-environment happy-dom

import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Quasar,
  QBtn,
  QIcon,
  QItem,
  QItemLabel,
  QItemSection,
  QMenu,
  QTooltip,
  ClosePopup,
} from "quasar";
import { runRemoteBackground, runTakeControl, runWebVNC } from "@/api/agents";
import { fetchAgentRustDesk } from "@/api/rustdesk";
import RustDeskConnect from "@/components/modals/agents/RustDeskConnect.vue";
import AgentRemoteActions from "./AgentRemoteActions.vue";
import { remoteToolsHint } from "./remoteAccess";

// Use the browser build (Node normally resolves Quasar's SSR entry).
vi.mock("quasar", () => import("quasar/dist/quasar.client.js"));
vi.mock("@/api/agents", () => ({
  runTakeControl: vi.fn(),
  runRemoteBackground: vi.fn(),
  runWebVNC: vi.fn(),
}));
vi.mock("@/api/rustdesk", () => ({ fetchAgentRustDesk: vi.fn() }));
vi.mock("@/components/modals/agents/RustDeskConnect.vue", () => ({
  default: { name: "RustDeskConnect" },
}));

const device = {
  agent_id: "a1",
  hostname: "Workstation",
  plat: "windows",
  status: "online",
};
const installed = {
  available: true,
  supported: true,
  installed: true,
  rustdesk_id: "123",
};
const dialog = vi.fn();
let app;
const menu = () => document.querySelector('[role="menu"]');
const items = () => [...document.querySelectorAll('[role="menuitem"]')];
const trigger = () => document.querySelector('[aria-haspopup="menu"]');
const tools = () => document.querySelector(".remote-tools button");

function mount(props = {}) {
  const agent = ref(device);
  app = createApp(() =>
    h(AgentRemoteActions, { agent: agent.value, ...props }),
  );
  app.use(Quasar, {
    components: {
      QBtn,
      QIcon,
      QItem,
      QItemLabel,
      QItemSection,
      QMenu,
      QTooltip,
    },
    directives: { ClosePopup },
  });
  app.config.globalProperties.$q.dialog = dialog;
  app.mount(document.body.appendChild(document.createElement("main")));
  return agent;
}

afterEach(() => {
  app.unmount();
  document.body.replaceChildren();
  vi.resetAllMocks();
});

async function open() {
  trigger().focus();
  trigger().click();
  await nextTick();
  await nextTick();
  expect(trigger().getAttribute("aria-expanded")).toBe("true");
  expect(menu()).toBeTruthy();
  expect(document.querySelector("main").contains(menu())).toBe(false);
  expect(runTakeControl).not.toHaveBeenCalled();
  expect(dialog).not.toHaveBeenCalled();
}

describe("Remote Control", () => {
  it("checks a table row only on open and launches RustDesk via the existing dialog", async () => {
    fetchAgentRustDesk.mockResolvedValue(installed);
    mount({ compact: true });
    expect(fetchAgentRustDesk).not.toHaveBeenCalled();
    await open();
    expect(fetchAgentRustDesk).toHaveBeenCalledWith(
      "a1",
      expect.objectContaining({ silent: true }),
    );
    expect(
      items().map((item) => item.querySelector(".q-item__label").textContent),
    ).toEqual(["Remote Control (Mesh)", "RustDesk", "VNC"]);
    items()[1].click();
    expect(dialog).toHaveBeenCalledWith({
      component: RustDeskConnect,
      componentProps: {
        agent: device,
        rustdesk: installed,
        justInstalled: false,
      },
    });
    expect(runTakeControl).not.toHaveBeenCalled();
  });

  it.each([
    { installed: false },
    { available: false },
    { supported: false },
    { rustdesk_id: "" },
  ])("keeps only the Mesh routes for %j", async (missing) => {
    mount({ rustdesk: { ...installed, ...missing } });
    await open();
    expect(fetchAgentRustDesk).not.toHaveBeenCalled();
    expect(items()).toHaveLength(2);
    expect(menu().textContent).not.toContain("RustDesk");
    items()[0].click();
    expect(runTakeControl).toHaveBeenCalledWith("a1");
    await vi.waitFor(() =>
      expect(trigger().getAttribute("aria-expanded")).toBe("false"),
    );
  });

  it("keeps VNC on the selected agent while the port dialog is open", async () => {
    const agent = mount({ rustdesk: installed });
    await open();
    const onOk = vi.fn();
    dialog.mockReturnValue({ onOk });
    items()[2].click();
    expect(runWebVNC).not.toHaveBeenCalled();
    agent.value = { ...device, agent_id: "other" };
    await nextTick();
    onOk.mock.calls[0][0]("5901");
    expect(runWebVNC).toHaveBeenCalledWith("a1", "5901");
  });

  it("ignores a late response after changing the selected device", async () => {
    const first = Promise.withResolvers();
    fetchAgentRustDesk
      .mockReturnValueOnce(first.promise)
      .mockRejectedValueOnce(new Error("denied"));
    const agent = mount();
    await open();
    agent.value = { ...device, agent_id: "second" };
    await nextTick();
    await open();
    first.resolve(installed);
    await nextTick();
    await nextTick();
    expect(menu().textContent).not.toContain("RustDesk");
    items()[0].click();
    expect(runTakeControl).toHaveBeenCalledWith("second");
  });

  it("moves focus by keyboard and dismisses on Escape", async () => {
    mount({ rustdesk: installed });
    await open();
    const [mesh, rustdesk] = items();
    await vi.waitFor(() => expect(document.activeElement).toBe(mesh));
    mesh.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    expect(document.activeElement).toBe(rustdesk);
    for (const type of ["keydown", "keyup"])
      rustdesk.dispatchEvent(
        new KeyboardEvent(type, { key: "Escape", keyCode: 27, bubbles: true }),
      );
    await vi.waitFor(() => expect(menu()).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger()));
    expect(runTakeControl).not.toHaveBeenCalled();
  });

  it("dismisses on outside press without launching", async () => {
    mount({ rustdesk: installed });
    await open();
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    await vi.waitFor(() => expect(menu()).toBeNull());
    expect(dialog).not.toHaveBeenCalled();
    expect(runTakeControl).not.toHaveBeenCalled();
  });
});

describe("Remote Tools", () => {
  it("keeps the platform and device in the existing launch handler", () => {
    mount();
    expect(tools().textContent).toContain("Remote Tools");
    tools().click();
    expect(runRemoteBackground).toHaveBeenCalledWith("a1", "windows");
  });

  it("names the registry only for Windows devices", () => {
    expect(remoteToolsHint("windows")).toContain("Registry");
    expect(remoteToolsHint("linux")).not.toContain("Registry");
  });

  it("requires the agent online but keeps desktop routes available", async () => {
    mount({ agent: { ...device, status: "offline" }, rustdesk: installed });
    expect(tools().disabled).toBe(true);
    await open();
    expect(items()).toHaveLength(3);
  });
});
