// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// @vitest-environment happy-dom

import { createApp, h } from "vue";
import { createStore } from "vuex";
import { afterEach, expect, it, vi } from "vitest";
import * as quasar from "quasar";
import SendCommand from "@/components/modals/agents/SendCommand.vue";
import RunScript from "@/components/modals/agents/RunScript.vue";
import AgentActionMenu from "./AgentActionMenu.vue";

// Use the browser build (Node normally resolves Quasar's SSR entry).
vi.mock("quasar", () => import("quasar/dist/quasar.client.js"));
vi.mock("vue-router", () => ({ useRoute: () => ({ params: {} }) }));
vi.mock("@/router", () => ({ default: {} }));
// pulls in the code editor
vi.mock("@/components/scripts/ScriptFormModal.vue", () => ({ default: {} }));
vi.mock("./useAgentMenuLists", async () => {
  const { ref } = await import("vue");
  return {
    useAgentMenuLists: () => ({
      catalog: ref([]),
      catalogDenied: ref(false),
      catalogFailed: ref(false),
      webLinks: ref([]),
      starred: ref([{ id: 7, name: "Clean temp" }]),
      load: vi.fn(),
    }),
  };
});
vi.mock("./useRustDeskMenu", async () => {
  const { ref } = await import("vue");
  return {
    useRustDeskMenu: () => ({ entries: ref([]), refresh: vi.fn() }),
  };
});

let app;
afterEach(() => {
  app.unmount();
  document.body.replaceChildren();
});

it("offers commands and scripts for an offline device", () => {
  const dialog = vi.fn();
  const agent = {
    agent_id: "a1",
    hostname: "NOTEBOOK",
    plat: "linux",
    status: "offline",
    tags: [],
  };
  app = createApp(() => h(AgentActionMenu, { agent }));
  app.use(quasar.Quasar, {
    components: Object.fromEntries(
      Object.entries(quasar).filter(([name]) => /^Q[A-Z]/.test(name)),
    ),
    directives: { ClosePopup: quasar.ClosePopup },
  });
  app.use(createStore({ state: { agents: [] } }));
  app.config.globalProperties.$q.dialog = dialog;
  app.mount(document.body.appendChild(document.createElement("main")));

  const entry = (label) =>
    [...document.querySelectorAll(".q-item")].find(
      (i) => i.querySelector(".q-item__label")?.textContent.trim() === label,
    );
  const disabled = (label) => entry(label).getAttribute("aria-disabled");
  expect(disabled("Remote Tools")).toBe("true");
  expect(disabled("Run favorited script")).toBeNull();
  entry("Send command").click();
  entry("Run script").click();
  expect(dialog.mock.calls.map(([options]) => options.component)).toEqual([
    SendCommand,
    RunScript,
  ]);
});
