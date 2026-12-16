// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

// arrow keys, Home and End walk the menu items
export function onMenuKeydown(e) {
  const items = [...e.currentTarget.querySelectorAll(".q-item")];
  const last = items.length - 1;
  const at = items.indexOf(document.activeElement);
  const target = {
    ArrowDown: Math.min(at + 1, last),
    ArrowUp: Math.max(at - 1, 0),
    Home: 0,
    End: last,
  }[e.key];
  if (target === undefined) return;
  e.preventDefault();
  items[target]?.focus();
}
