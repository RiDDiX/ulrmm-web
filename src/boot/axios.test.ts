// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loginFailureText,
  unreachableText,
  withoutRequest,
} from "@/boot/axios";

const API = "https://api.test";

beforeEach(() => {
  vi.stubEnv("QUASAR_PROD", "1");
  vi.stubGlobal("window", { _env_: { PROD_URL: API } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("unreachableText", () => {
  it("reports a missing env-config.js without a request", async () => {
    vi.stubGlobal("window", {});
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await unreachableText()).toMatch(/configuration is missing/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("blames the address when the API host answers", async () => {
    const fetch = vi.fn(async () => new Response(null));
    vi.stubGlobal("fetch", fetch);
    const text = await unreachableText();
    expect(text).toContain(
      `The server ${API} answers, but the browser blocked the request.`,
    );
    expect(fetch).toHaveBeenCalledWith(
      `${API}/core/health/`,
      expect.objectContaining({ mode: "no-cors", cache: "no-store" }),
    );
  });

  it("blames certificate or name when the probe fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    expect(await unreachableText()).toContain(`Cannot reach ${API}.`);
  });

  it("gives up on a probe that hangs", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((_, fail) =>
            signal.addEventListener("abort", () => fail(signal.reason)),
          ),
      ),
    );
    const text = unreachableText();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await text).toContain(`Cannot reach ${API}.`);
  });
});

describe("loginFailureText", () => {
  const failed = (status: number, data?: unknown) => ({
    response: { status, data },
  });

  it("names the status on a server error", async () => {
    expect(
      await loginFailureText(failed(502, "<html>"), "Bad credentials"),
    ).toBe("The server reported an error (HTTP 502). Try again later.");
  });

  it("never shows an HTML 400 page", async () => {
    const page = "\n<html><body>400 Bad Request</body></html>";
    expect(await loginFailureText(failed(400, page), "Bad credentials")).toBe(
      "Bad credentials",
    );
  });

  it("shows the server's own 400 sentence", async () => {
    expect(await loginFailureText(failed(400, "Key unreadable"), "x")).toBe(
      "Key unreadable",
    );
  });

  it("shows non_field_errors", async () => {
    const body = { non_field_errors: ["Bad credentials"] };
    expect(await loginFailureText(failed(400, body), "x")).toBe(
      "Bad credentials",
    );
  });

  it("falls back on anything else", async () => {
    expect(await loginFailureText(failed(403, {}), "fallback")).toBe(
      "fallback",
    );
  });

  it("reports a missing env-config.js even with a response", async () => {
    vi.stubGlobal("window", {});
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await loginFailureText(failed(405, "<html>"), "x")).toMatch(
      /configuration is missing/,
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("probes the API host when there is no response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    expect(await loginFailureText(new Error("Network Error"), "x")).toContain(
      `Cannot reach ${API}.`,
    );
  });
});

it("drops signing payloads and recovery headers from rejected requests", () => {
  const config = {
    data: { credentials: { password: "private-payload" } },
    headers: {
      Authorization: "private-auth",
      "X-Recovery-Token": "private-token",
    },
  };
  const request = { config };
  const response = { status: 403, data: { stepup: true }, config, request };
  const result = withoutRequest({ config, request, response, cause: request });
  expect(JSON.stringify(result)).not.toContain("private-");
  expect(result.response).toMatchObject({
    status: 403,
    data: { stepup: true },
  });
  expect(
    withoutRequest({ code: "ERR_CANCELED", __CANCEL__: true }),
  ).toMatchObject({
    code: "ERR_CANCELED",
    __CANCEL__: true,
  });
});
