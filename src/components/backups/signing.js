// SPDX-FileCopyrightText: 2026 RiDDiX / Maximilian Hammerschmid
// SPDX-License-Identifier: FSL-1.1-ALv2

export const providers = [
  {
    value: "internal_pki",
    label: "Internal PKI",
    cost: "Included",
    user: "Managed hosts",
    kernel: "Test hosts only",
    linux: "MOK and ISO",
    reputation: "Private trust",
    hint: "Create a root, then assign hosts. Publish the leaf for MOK.",
    tsa: true,
  },
  {
    value: "local_pkcs12",
    label: "Local certificate",
    cost: "Own certificate / HSM",
    user: "Yes",
    kernel: "Requires Microsoft submission",
    linux: "PFX for MOK",
    reputation: "Depends on certificate",
    hint: "Import a PKCS#12 file or select a worker PKCS#11 device.",
    tsa: true,
  },
  {
    value: "ms_hardware_dev_center",
    label: "Microsoft Hardware Dev Center",
    cost: "Partner account and EV",
    user: "Drivers",
    kernel: "WHCP / WHQL or eligible attestation",
    linux: "No",
    reputation: "Driver policy",
    hint: "Existing hardware product and EV signer. Use WHCP for retail. Test submissions are real.",
    fields: ["product", "ev_provider"],
    secrets: ["tenant", "client", "client_secret"],
  },
  {
    value: "signpath_foundation",
    label: "SignPath Foundation",
    cost: "Free for approved OSI projects",
    user: "Yes",
    kernel: "No",
    linux: "No",
    reputation: "Public signing",
    hint: "Approved project, signing policy and CI access. Approval can be required.",
    fields: ["organization", "project", "policy"],
    secrets: ["token"],
  },
  {
    value: "certum_oss",
    label: "Certum OSS",
    cost: "Paid OSS certificate",
    user: "Yes",
    kernel: "No",
    linux: "No",
    reputation: "Public signing",
    hint: "Check eligibility. Use the card or a SimplySign session with a PKCS#11 module.",
    tsa: true,
  },
  {
    value: "azure_artifact_signing",
    label: "Azure Artifact Signing",
    cost: "Paid subscription",
    user: "Yes, user mode only",
    kernel: "No WHQL",
    linux: "No",
    reputation: "No automatic bypass",
    hint: "Validated account, signer role and timestamp service required. No kernel approval.",
    fields: ["region", "account", "profile"],
    secrets: ["tenant", "client", "client_secret"],
    tsa: true,
  },
  {
    value: "sigstore_cosign",
    label: "Sigstore / Cosign",
    cost: "OSS, public service available",
    user: "Detached proof",
    kernel: "No",
    linux: "ISO, SBOM, OCI",
    reputation: "No",
    hint: "Use a short-lived OIDC token or a key pair. Public signing can disclose identity and digest.",
    fields: ["issuer", "identity"],
  },
];
export const waves = ["canary", "group", "fleet"];
export function providerInputs(def, hardware, keyPair) {
  if (def.value === "certum_oss" || (def.value === "local_pkcs12" && hardware))
    return {
      kind: def.value === "certum_oss" ? def.value : "pkcs11_hsm",
      fields: ["device"],
      secrets: ["uri", "pin", "certificates"],
    };
  if (def.value === "local_pkcs12")
    return { kind: def.value, fields: [], secrets: ["password"] };
  if (def.value === "sigstore_cosign" && keyPair)
    return {
      kind: def.value,
      fields: def.fields,
      secrets: ["cosign_key", "public_key", "password"],
    };
  return {
    kind: def.value,
    fields: def.fields || [],
    secrets: def.value === "sigstore_cosign" ? ["oidc"] : def.secrets || [],
  };
}
export function providerStatus(row) {
  if (row.revoked) return ["grey", "Revoked"];
  if (row.warning === 0) return ["negative", "Expired"];
  if (row.warning != null)
    return [
      row.warning <= 7 ? "negative" : "warning",
      "Due within " + row.warning + " days",
    ];
  return row.expires_at ? ["positive", "Active"] : ["grey", "Expiry unknown"];
}
// counts is {wave: {status: hosts}} for the whole rollout; items stop at 200
export function waveSummary(counts, wave) {
  const rows = Object.entries(counts?.[wave] || {});
  const sum = (keep) =>
    rows.reduce((n, [status, hosts]) => (keep(status) ? n + hosts : n), 0);
  return {
    ok: sum((s) => s === "healthy"),
    bad: sum((s) => ["failed", "blocked", "timeout", "rollback"].includes(s)),
    total: sum(() => true),
  };
}
export function rolloutRequest(
  artifact,
  members,
  soak,
  threshold,
  watchdog,
  optIn,
) {
  const ids = waves.flatMap((w) => members[w]);
  if (!members.canary.length || new Set(ids).size !== ids.length)
    throw new Error("Choose pilot hosts and use each host in one wave only.");
  for (const [key, n, lo, hi] of [
    ["Soak", soak, 1, 604800],
    ["Threshold", threshold, 0, 100],
    ["Watchdog", watchdog, 30, 3600],
  ]) {
    if (!Number.isInteger(n) || n < lo || n > hi)
      throw new Error(key + " must be between " + lo + " and " + hi + ".");
  }
  return {
    artifact,
    members,
    soak,
    threshold,
    watchdog,
    allow_unsigned_or_test_signed_kernel_driver: optIn === true,
  };
}
