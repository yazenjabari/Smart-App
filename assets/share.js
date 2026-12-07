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

  var composition = {
    resourceType: "Composition",
    status: "final",
    type: loinc("60591-5", "Patient summary Document"),
    subject: { reference: patientEntry.fullUrl },
    date: new Date().toISOString(),
    title: "International Patient Summary",
    author: [{ display: "HealthBridge" }],
    section: [
      section("Problems", "11450-4", problems),
      section("Allergies and intolerances", "48765-2", allergies),
      section("Medications", "10160-0", medications),
      section("Immunizations", "11369-6", immunizations),
      section("Results", "30954-2", results)
    ]
  };
  entries.unshift(entry(composition));

  return {
    resourceType: "Bundle",
    type: "document",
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

function section(title, code, entries) {
  var section = { title: title, code: loinc(code, title) };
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

