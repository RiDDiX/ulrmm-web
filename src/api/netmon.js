// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

import axios from "axios";

const baseUrl = "/netmon/devices";

export async function fetchNetworkDevices() {
  const { data } = await axios.get(`${baseUrl}/`);
  return data;
}

export async function saveNetworkDevice(id, payload) {
  const { data } = id
    ? await axios.put(`${baseUrl}/${id}/`, payload)
    : await axios.post(`${baseUrl}/`, payload);
  return data;
}

export async function removeNetworkDevice(id) {
  const { data } = await axios.delete(`${baseUrl}/${id}/`);
  return data;
}

// current probes from server; result not stored
export async function testNetworkDevice(id) {
  const { data } = await axios.post(`${baseUrl}/${id}/test/`);
  return data;
}

// {printer, pages_per_day, supplies: [{key, ..., history, replaced, days_left}]}
export async function fetchSupplies(id) {
  const { data } = await axios.get(`${baseUrl}/${id}/supplies/`);
  return data;
}

const vlanUrl = "/netmon/vlans";

export async function fetchSiteVlans(site) {
  const { data } = await axios.get(`${vlanUrl}/`, { params: { site } });
  return data;
}

export async function saveVlan(id, payload) {
  const { data } = id
    ? await axios.put(`${vlanUrl}/${id}/`, payload)
    : await axios.post(`${vlanUrl}/`, payload);
  return data;
}

export async function removeVlan(id) {
  const { data } = await axios.delete(`${vlanUrl}/${id}/`);
  return data;
}

// {available}: how many synced VLANs the import would add to the site
export async function fetchVlanImport(site) {
  const { data } = await axios.get(`${vlanUrl}/import/`, { params: { site } });
  return data;
}

// copies the UniFi/OPNsense VLANs into the site: {created, skipped: [{vid, reason}]}
export async function importVlans(site) {
  const { data } = await axios.post(`${vlanUrl}/import/`, { site });
  return data;
}

// [{type, id, name, kind, ips, vlan, status, message}] for devices and agents
export async function fetchVlanCheck(site) {
  const { data } = await axios.get(`${vlanUrl}/check/`, { params: { site } });
  return data;
}

// {vlan, status, message}
export async function fetchAgentVlan(agentId) {
  const { data } = await axios.get(`${vlanUrl}/agent/${agentId}/`);
  return data;
}
