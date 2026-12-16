// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { runWebVNC } from "@/api/agents";
import RustDeskConnect from "@/components/modals/agents/RustDeskConnect.vue";

export const REMOTE_TOOLS = {
  label: "Remote Tools",
  icon: "handyman",
};

// the registry tab exists on Windows only
export const remoteToolsHint = (plat) =>
  `Terminal, File Browser, ${plat === "windows" ? "Registry, " : ""}Services, Processes & Logs`;

export function canConnectRustDesk(status) {
  return !!(
    status?.available &&
    status.supported &&
    status.installed &&
    status.rustdesk_id
  );
}

export function connectRustDesk(
  quasar,
  agent,
  rustdesk,
  justInstalled = false,
) {
  quasar.dialog({
    component: RustDeskConnect,
    componentProps: { agent, rustdesk, justInstalled },
  });
}

// Keep the original target even if the quick panel changes during the prompt.
export function askVncPort(quasar, agentId) {
  quasar
    .dialog({
      cancel: true,
      persistent: true,
      prompt: { model: "5900", type: "text" },
      title: "VNC Server Port",
      ok: { label: "Launch", color: "primary" },
      message: "Enter the VNC server port:",
    })
    .onOk((port) => runWebVNC(agentId, port));
}
