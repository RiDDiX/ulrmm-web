// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { expect, it } from "vitest";
import { uninstallCommand } from "./software";

it("prefers the quiet command and preserves registry quoting and flags", () => {
  const uninstall = String.raw`C:\Program Files\UrBackup\Uninstall.exe`;
  const quiet = String.raw`"C:\Vendor App\unins.exe" /config="C:\a b.ini" /S`;
  expect(uninstallCommand({ uninstall, quiet_uninstall: quiet })).toBe(quiet);
  expect(uninstallCommand({ quiet_uninstall: quiet })).toBe(quiet);
  expect(uninstallCommand({ uninstall, quiet_uninstall: " " })).toBe(uninstall);
  const msi = " MsiExec.exe /I{GUID} /quiet ";
  expect(uninstallCommand({ uninstall: msi })).toBe(msi);
  expect(
    uninstallCommand({ uninstall: 1, quiet_uninstall: "" }),
  ).toBeUndefined();
});
