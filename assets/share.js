import { description, observationValue, statusText } from "./clinical.js";

// SMART Health Link: encrypt the IPS, host it on the public SHL demo API,
// then put that short manifest URL in the link. Spec:
// https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html
export async function createHealthLink(data) {
  var status = document.getElementById("share-status");
  status.textContent = "Encrypting the summary…";
  var jose = await import("https://cdn.jsdelivr.net/npm/jose@4.15.5/+esm");
  var bundle = ipsBundle(data);
  var keyBytes = crypto.getRandomValues(new Uint8Array(32));
  var key = base64url(keyBytes);
  var token = await new jose.CompactEncrypt(new TextEncoder().encode(JSON.stringify(bundle)))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", cty: "application/fhir+json" })
    .encrypt(keyBytes);

  status.textContent = "Hosting the encrypted file…";
  var created = await fetch("https://api.vaxx.link/api/shl", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  if (!created.ok) throw new Error("Could not create a health link (" + created.status + ").");
  var shl = await created.json();
  var uploaded = await fetch("https://api.vaxx.link/api/shl/" + encodeURIComponent(shl.id) + "/file", {
    method: "POST",
    headers: {
      "content-type": "application/fhir+json",
      authorization: "Bearer " + shl.managementToken
    },
    body: token
  });
  if (!uploaded.ok) throw new Error("Could not host the encrypted summary (" + uploaded.status + ").");

  var payload = {
    url: "https://api.vaxx.link/api/shl/" + shl.id,
    key: key,
    label: "International Patient Summary"
  };
  var shlink = "shlink:/" + base64url(JSON.stringify(payload));
  var viewer = "https://viewer.tcpdev.org/shlink.html#" + shlink;

  return viewer;
}

export function ipsBundle(data) {
  var patient = data.patient;
  var patientEntry = entry(patient, data.server);
  var entries = [patientEntry];
  var problems = data.problems.map(function (resource) { return entry(resource, data.server); });
  var allergies = data.allergies.map(function (resource) { return entry(resource, data.server); });
  var medications = data.medications.map(function (resource) { return entry(resource, data.server); });
  var immunizations = data.immunizations.map(function (resource) { return entry(resource, data.server); });
  var results = data.results.map(function (resource) { return entry(resource, data.server); });
  entries = entries.concat(problems, allergies, medications, immunizations, results);

  const limited = new Set(data.limited || []);
  const coverage = limited.size
    ? "Incomplete summary. Some searches reached the five-page limit. Additional records, including newer results, may exist."
    : "All five clinical searches completed. Coverage is limited to records returned by the sandbox.";
  var composition = {
    text: narrative(coverage),
    resourceType: "Composition",
    status: "final",
    type: loinc("60591-5", "Patient summary Document"),
    subject: { reference: patientEntry.fullUrl },
    date: new Date().toISOString(),
    title: limited.size ? "International Patient Summary (incomplete)" : "International Patient Summary",
    author: [{ display: "HealthBridge" }],
    section: [
      section("Problems", "11450-4", problems, limited.has("problems")),
      section("Allergies and intolerances", "48765-2", allergies, limited.has("allergies")),
      section("Medications", "10160-0", medications, limited.has("medications")),
      section("Immunizations", "11369-6", immunizations, limited.has("immunizations")),
      section("Results", "30954-2", results, limited.has("results"))
    ]
  };
  entries.unshift(entry(composition));

  return {
    resourceType: "Bundle",
    type: "document",
    identifier: { system: "urn:ietf:rfc:3986", value: "urn:uuid:" + crypto.randomUUID() },
    timestamp: new Date().toISOString(),
    entry: entries
  };
}

function entry(resource, server) {
  var fullUrl = server && resource.id
    ? server.replace(/\/$/, "") + "/" + resource.resourceType + "/" + resource.id
    : "urn:uuid:" + crypto.randomUUID();
  return { fullUrl: fullUrl, resource: resource };
}

function narrative(message, items = []) {
  // FHIR narratives are XHTML. Only fixed markup is allowed through.
  const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const list = items.map(item => "<li>" + escape(item) + "</li>").join("");
  return {
    status: "generated",
    div: '<div xmlns="http://www.w3.org/1999/xhtml"><p>' + escape(message) + "</p>"
      + (list ? "<ul>" + list + "</ul>" : "") + "</div>"
  };
}

function section(title, code, entries, limited) {
  const coverage = limited ? "Incomplete. Only the first five pages were retrieved." : "Search completed.";
  const message = coverage + (entries.length ? " Retrieved records: " + entries.length + "." : " No information available.");
  const items = entries.map(({ resource }) =>
    [description(resource), statusText(resource), observationValue(resource)].filter(Boolean).join(" · "));
  var section = { title, code: loinc(code, title), text: narrative(message, items) };
  if (entries.length) {
    section.entry = entries.map(function (item) { return { reference: item.fullUrl }; });
  } else {
    section.emptyReason = { text: "No information available" };
  }
  return section;
}

function loinc(code, display) {
  return { coding: [{ system: "http://loinc.org", code: code, display: display }] };
}

function base64url(value) {
  var bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  var binary = "";
  bytes.forEach(function (byte) { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
