// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { describe, expect, it } from "vitest";
import {
  kindMeta,
  kindOptions,
  lowestSupply,
  parseSubnets,
  printerErrors,
  sparkPath,
  supplyColor,
  supplyLevel,
  supplyRows,
  vlanText,
} from "@/components/netmon/netmon";
import { NO_VALUE } from "@/utils/format";

describe("parseSubnets", () => {
  it("normalizes, dedupes and accepts commas, spaces and semicolons", () => {
    expect(parseSubnets("10.0.20.7/24, 10.0.20.0/24;192.168.1.0/32")).toEqual({
      subnets: ["10.0.20.0/24", "192.168.1.0/32"],
      error: "",
    });
    expect(parseSubnets("  ")).toEqual({ subnets: [], error: "" });
  });

  it.each([
    ["10.0.20.0", "10.0.20.0 is not a network like 10.0.20.0/24"],
    ["10.0.20.0/33", "10.0.20.0/33 is not a network like 10.0.20.0/24"],
    ["10.0.300.0/24", "10.0.300.0/24 is not a network like 10.0.20.0/24"],
    ["fd00::/64", "fd00::/64 is not a network like 10.0.20.0/24"],
    ["10.0.0.0/7", "10.0.0.0/7: the prefix has to be /8 to /32"],
  ])("rejects %s", (text, error) => {
    expect(parseSubnets(text).error).toBe(error);
  });

  it("allows 16 subnets, not 17", () => {
    const nets = (n) =>
      Array.from({ length: n }, (_, i) => `10.${i}.0.0/16`).join(",");
    expect(parseSubnets(nets(16)).error).toBe("");
    expect(parseSubnets(nets(17)).error).toBe("At most 16 subnets");
  });
});

describe("kinds", () => {
  it("counts every type for the filter", () => {
    const rows = [{ kind: "printer" }, { kind: "printer" }, { kind: "ups" }];
    const options = kindOptions(rows);
    expect(options[0]).toEqual({ value: "all", label: "All (3)" });
    expect(options.find((o) => o.value === "printer").label).toBe(
      "Printer (2)",
    );
    expect(options.find((o) => o.value === "switch").label).toBe("Switch (0)");
    expect(options).toHaveLength(9);
  });

  it("falls back to Other and knows the agent types", () => {
    expect(kindMeta(undefined).label).toBe("Other");
    expect(kindMeta("workstation").label).toBe("Workstation");
  });

  it("prints a VLAN as vid and name", () => {
    expect(vlanText({ vid: 30, name: "Printers" })).toBe("30 Printers");
    expect(vlanText(null)).toBe(NO_VALUE);
  });
});

describe("printer", () => {
  it("colours colourants and supply names", () => {
    expect(supplyColor("black", "")).toBe("#1f2328");
    expect(supplyColor("Light Cyan", "")).toBe("#7dd3fc");
    expect(supplyColor("", "Cyan Toner Cartridge")).toBe("#00a0dc");
    expect(supplyColor("photo black", "")).toBe("#1f2328");
    expect(supplyColor("", "Waste Toner Box")).toBeNull();
    expect(supplyColor(undefined, undefined)).toBeNull();
  });

  it("splits error states into faults and warnings", () => {
    expect(printerErrors(["paper jam", "low toner"])).toEqual([
      { label: "Paper jam", cls: "rmm-pill--negative" },
      { label: "Low toner", cls: "rmm-pill--warning" },
    ]);
    expect(printerErrors(undefined)).toEqual([]);
  });

  it("picks the emptiest supply for the toner cell", () => {
    const black = { name: "Black", percent: 42 };
    const magenta = { name: "Magenta", percent: 9 };
    const yellow = { name: "Yellow", percent: null, state: "some" };
    const drum = { name: "Drum", percent: null, state: "unknown" };
    expect(lowestSupply([black, yellow, magenta, drum])).toBe(magenta);
    expect(lowestSupply([drum, yellow])).toBe(yellow);
    expect(lowestSupply([drum])).toBe(drum);
    expect(lowestSupply(undefined)).toBeNull();
  });

  it("words levels for supplies and receptacles", () => {
    expect(supplyLevel({ percent: 40, state: "ok" })).toBe("40% left");
    expect(supplyLevel({ percent: 0, class: "receptacle" })).toBe(
      "0% space left",
    );
    expect(supplyLevel({ percent: null, state: "some" })).toBe("some left");
    expect(supplyLevel({ percent: null, state: "unknown" })).toBe("unknown");
  });

  it("takes type and class from the printer block", () => {
    const rows = supplyRows({
      printer: {
        supplies: [{ key: "1.2", type: "waste toner", class: "receptacle" }],
      },
      supplies: [{ key: "1.2", percent: 80 }, { key: "1.1" }],
    });
    expect(rows[0]).toMatchObject({ type: "waste toner", percent: 80 });
    expect(rows[1]).toEqual({ key: "1.1" });
    expect(supplyRows(null)).toEqual([]);
  });

  it("draws the history over its days, only from two points on", () => {
    const history = [
      ["2026-11-01", 100],
      ["2026-11-03", 0],
      ["2026-11-05", 50],
    ];
    expect(sparkPath(history, 100, 22)).toBe("M0.0 1.0 L50.0 21.0 L100.0 11.0");
    expect(sparkPath([["2026-11-01", 30]], 100, 22)).toBe("");
    expect(sparkPath([], 100, 22)).toBe("");
    expect(sparkPath(undefined, 100, 22)).toBe("");
  });
});
