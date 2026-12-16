// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import axios from "axios";
import { Notify } from "quasar";
import { useAuthStore } from "@/stores/auth";
import { useDashboardStore } from "@/stores/dashboard";
import { humanizeFieldKey } from "@/utils/notify";

// window._env_ is missing when /env-config.js is: nginx serves index.html
export const getBaseUrl = () =>
  import.meta.env.QUASAR_PROD
    ? window._env_?.PROD_URL
    : import.meta.env.DEV_API;

// a request without any response: say why the browser got none
export async function unreachableText() {
  const base = getBaseUrl();
  if (!base) {
    return "Dashboard configuration is missing (env-config.js). Run the update again.";
  }
  const probe = new AbortController();
  const timer = setTimeout(() => probe.abort(), 5000);
  try {
    // an opaque reply still proves DNS and TLS work, so CORS rejected the call
    await fetch(`${base}/core/health/`, {
      mode: "no-cors",
      cache: "no-store",
      signal: probe.signal,
    });
    return `The server ${base} answers, but the browser blocked the request. Open the dashboard at the address set during install.`;
  } catch {
    return `Cannot reach ${base}. Open it in a new tab once to accept its certificate, or check that the name resolves on this PC.`;
  } finally {
    clearTimeout(timer);
  }
}

// sign-in step text. The login requests are silent: bad credentials arrive
// as non_field_errors, anything else unknown shows the fallback
export async function loginFailureText(err, fallback) {
  const res = err?.response;
  // without a base URL the request went to the dashboard's own origin, which
  // answers with index.html or 405
  if (!res || !getBaseUrl()) return unreachableText();
  if (res.status >= 500) {
    return `The server reported an error (HTTP ${res.status}). Try again later.`;
  }
  const body = res.data;
  // the server's own sentence (400), e.g. an unreadable two-factor key; an
  // HTML error page from the proxy is never shown
  if (
    res.status === 400 &&
    typeof body === "string" &&
    body &&
    !body.trimStart().startsWith("<")
  ) {
    return body;
  }
  const list = body?.non_field_errors;
  return Array.isArray(list) && typeof list[0] === "string"
    ? list[0]
    : fallback;
}

// Both the Axios error and its response can retain the original request,
// including credentials, signing payloads and recovery session headers.
export function withoutRequest(error) {
  const { name, message, code, status, response, __CANCEL__ } = error;
  return {
    name,
    message,
    code,
    status,
    __CANCEL__,
    response: response && {
      status: response.status,
      statusText: response.statusText,
      data: response.data,
      headers: response.headers,
    },
  };
}

const reject = (error) => Promise.reject(withoutRequest(error));

const signedIn = () => useAuthStore().token != null;

// the dashboard store opens the dashinfo websocket with the current token
// when it is first created, so it must not be touched before login
function setOffline(value) {
  if (signedIn()) useDashboardStore().setOffline(value);
}

// no response, or 502/503 (504 on GET) with a token: unreachable.
// one banner instead of a toast. 504 on other methods stays an error.
function unreachable({ response, config }) {
  if (!response) return true;
  const { status } = response;
  const gateway =
    status === 502 ||
    status === 503 ||
    (status === 504 && config?.method === "get");
  return gateway && signedIn();
}

// a nested serializer's error ({ field: { 0: [msg] } }, [{}, { name: [msg] }])
// -> its first message
function firstMessage(value) {
  if (typeof value !== "object" || value === null) return value;
  for (const item of Object.values(value)) {
    const message = firstMessage(item);
    if (message != null && message !== "") return message;
  }
  return undefined;
}

// 4xx body -> one line: the server's sentence, or "Field: problem"
async function clientErrorText({ config, response: { data } }) {
  if (config.responseType === "blob") {
    return (await data.text()).replace(/^"|"$/g, "");
  }
  if (data?.non_field_errors) return data.non_field_errors[0];
  if (typeof data === "string") return data;
  if (typeof data?.detail === "string") return data.detail;
  // a list body: ValidationError raised in a view, or many=True errors
  if (Array.isArray(data)) return firstMessage(data);
  if (data && typeof data === "object") {
    const [key, value] = Object.entries(data)[0] ?? [];
    const message = firstMessage(value);
    if (message != null) return `${humanizeFieldKey(key)}: ${message}`;
  }
  return undefined;
}

// the toast text, or undefined to stay quiet
async function errorText(error) {
  const { status, data } = error.response;
  if (status === 403) {
    // reads (and PATCH-based queries) fail quietly on a missing permission
    const method = error.config.method;
    return method === "get" || method === "patch" ? undefined : data?.detail;
  }
  if (status >= 400 && status < 500) return clientErrorText(error);
  // 5xx and anything else: still a readable sentence, never a blank toast
  return `The server returned an error (${status}). Try again; if it keeps happening check the server log.`;
}

export default function ({ app, router }) {
  app.config.globalProperties.$axios = axios;
  axios.defaults.withCredentials = true;

  axios.interceptors.request.use((config) => {
    config.baseURL = getBaseUrl();
    const { token } = useAuthStore();
    if (token != null) config.headers.Authorization = `Token ${token}`;
    return config;
  });

  axios.interceptors.response.use(
    (response) => {
      setOffline(false);
      return response;
    },
    async (error) => {
      if (unreachable(error)) {
        setOffline(true);
        return reject(error);
      }

      // unauthorized: redirect only, no toast. noAuthRedirect callers
      // (the update log poll) handle the sign-out themselves.
      if (error.response.status === 401) {
        if (!error.config?.noAuthRedirect) router.push({ path: "/expired" });
        return reject(error);
      }
      if (error.config?.silent) return reject(error);

      const text = await errorText(error);
      if (text) {
        const { status, statusText } = error.response;
        Notify.create({
          color: "negative",
          message: text,
          caption: `${status}: ${statusText}`,
          timeout: 6000,
        });
      }
      return reject(error);
    },
  );
}
