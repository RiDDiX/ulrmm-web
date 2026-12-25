// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import axios from "axios";
import { SILENT_REQUEST_CONFIG } from "@/constants/constants";

const baseUrl = "/importers/sources";

// [{id, kind, name, url, verify_tls, options, secrets_set,
// push_plats, parts, removes_agent, from_file, last_fetch, last_import, last_error,
// run: id of the import that waits or runs, else null}]; superusers only
export async function fetchSources() {
  const { data } = await axios.get(`${baseUrl}/`, SILENT_REQUEST_CONFIG);
  return data;
}

export async function fetchSource(id) {
  const { data } = await axios.get(`${baseUrl}/${id}/`, SILENT_REQUEST_CONFIG);
  return data;
}

// secrets: {name: value}; empty keeps the stored one, null removes it
export async function saveSource(id, payload, config) {
  const { data } = id
    ? await axios.put(`${baseUrl}/${id}/`, payload, config)
    : await axios.post(`${baseUrl}/`, payload, config);
  return data;
}

export async function deleteSource(id) {
  const { data } = await axios.delete(`${baseUrl}/${id}/`);
  return data;
}

// reads the source in the background; poll fetchSource for last_fetch;
// 409 while a read or an import runs for it
export async function readSource(id) {
  const { data } = await axios.post(`${baseUrl}/${id}/fetch/`);
  return data;
}

// a source made with from_file: the export file and its key; answers the
// source with last_fetch set, 400 with a plain message, 409 while busy
export async function uploadSourceFile(id, file, key) {
  const form = new FormData();
  form.append("file", file);
  form.append("key", key);
  const { data } = await axios.post(
    `${baseUrl}/${id}/upload/`,
    form,
    SILENT_REQUEST_CONFIG,
  );
  return data;
}

// {part: {total, new_count, new: [names], existing_count, skipped_count,
// existing: [names], skipped: [{name, reason}]}}; devices also without_site and
// with_device_data, roles unknown_permissions, users note, clients and policies
// to_complete (names), policies and alert templates assigned ([{name: slot,
// reason: what it gets}]) and review (names switched on over there but not
// here), users disabled and sso (names), each with its _count; 400 with a plain
// message for a source read by an older version
export async function fetchPlan(id, config) {
  const { data } = await axios.get(`${baseUrl}/${id}/plan/`, config);
  return data;
}

// {run: id}; the import runs in the background, poll fetchRun. 409 while
// something else runs for the source. Without activate, policies, alert
// templates and the devices' own checks and tasks arrive switched off
export async function runImport(id, parts, activate = false) {
  const { data } = await axios.post(`${baseUrl}/${id}/import/`, {
    parts,
    activate,
  });
  return data;
}

// the last imports, newest first: [{id, username, parts, activate, state:
// queued | running | done | failed | cut_off, created_at, started_at,
// finished_at, error}]
export async function fetchRuns(id) {
  const { data } = await axios.get(
    `${baseUrl}/${id}/runs/`,
    SILENT_REQUEST_CONFIG,
  );
  return data;
}

// a row of fetchRuns plus progress: null | {part, done, total, finished:
// [parts]} and result: null | {part: number created, sites, linked, completed:
// {policies: n}, skipped: {part: [{name, reason}]}, skipped_total: {part: n},
// filled and filled_total the same for the slots it set}
export async function fetchRun(id, runId) {
  const { data } = await axios.get(
    `${baseUrl}/${id}/runs/${runId}/`,
    SILENT_REQUEST_CONFIG,
  );
  return data;
}

// agent_status is null until the ulrmm agent of the device enrolled
export async function fetchImportedDevices(id) {
  const { data } = await axios.get(`${baseUrl}/${id}/devices/`);
  return data;
}

// {linked: n}
export async function linkDevices(id) {
  const { data } = await axios.post(`${baseUrl}/${id}/link/`);
  return data;
}

// {released: n}; hands the devices the checks, tasks and patch policies the
// import held back, see held in fetchImportedDevices
export async function releaseDevices(id, devices) {
  const { data } = await axios.post(`${baseUrl}/${id}/release/`, { devices });
  return data;
}

// {queued: n, remove_requested: n}; the installer goes out in the background,
// with removeOld the old agent is taken off once the device is online here,
// which needs a current code; 409 while a read or an import runs for it
export async function migrateDevices(
  id,
  devices,
  removeOld = false,
  totp_code,
) {
  const { data } = await axios.post(`${baseUrl}/${id}/migrate/`, {
    devices,
    remove_old: removeOld,
    ...(removeOld && { totp_code }),
  });
  return data;
}

// {remove_requested: n}; the removal of the old agent without an installer,
// for devices whose agent here was installed another way
export async function removeOldAgent(id, devices, totp_code) {
  const { data } = await axios.post(`${baseUrl}/${id}/remove/`, {
    devices,
    totp_code,
  });
  return data;
}

// {withdrawn: n, in_flight: n}; only where the removal was not sent yet,
// in_flight counts those already being sent
export async function withdrawRemoval(id, devices) {
  const { data } = await axios.post(`${baseUrl}/${id}/withdraw/`, { devices });
  return data;
}
