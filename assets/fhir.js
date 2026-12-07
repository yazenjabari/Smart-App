import { resourceTypes } from "./clinical.js";

const pageLimit = 5;

function nextPage(bundle, server, current) {
  const link = bundle.link?.find(item => item.relation === "next")?.url;
  if (!link) return null;
  const base = new URL(server.replace(/\/$/, "") + "/");
  const next = new URL(link, new URL(current, base));
  // The sandbox also serves paging cursors on the bare FHIR base path.
  const insideBase = next.pathname === base.pathname.slice(0, -1) || next.pathname.startsWith(base.pathname);
  if (next.origin !== base.origin || !insideBase || next.username || next.password) {
    throw new Error("Unexpected pagination URL");
  }
  return next.href;
}

// The authorization client supplies the access token. Each initial search is
// scoped to the authorized patient and only server-issued pagination is followed.
export async function searchPatient(client, server, type) {
  const resources = [];
  const ids = new Set();
  const visited = new Set();
  let target = type + "?" + new URLSearchParams({ patient: client.patient.id, _count: "50" });
  try {
    for (let page = 0; target && page < pageLimit; page++) {
      if (visited.has(target)) throw new Error("Repeated pagination URL");
      visited.add(target);
      const bundle = await client.request(target);
      if (bundle?.resourceType !== "Bundle" || bundle.type !== "searchset") throw new Error("Unexpected search response");
      for (const { resource } of bundle.entry || []) {
        if (resource?.resourceType !== type || (resource.id && ids.has(resource.id))) continue;
        if (resource.id) ids.add(resource.id);
        resources.push(resource);
      }
      target = nextPage(bundle, server, target);
    }
    return { resources, status: target ? "limited" : "complete", retrievedAt: new Date() };
  } catch {
    return { resources, status: resources.length ? "partial" : "failed", retrievedAt: resources.length ? new Date() : null };
  }
}

export async function retrievePatient(client) {
  if (!client.patient.id) throw new Error("No authorized patient was selected.");
  const server = client.state.serverUrl;
  const [patientResult, results, metadata] = await Promise.all([
    client.patient.read().then(patient => ({ patient, retrievedAt: new Date() })).catch(() => ({})),
    Promise.all(Object.keys(resourceTypes).map(async type => [type, await searchPatient(client, server, type)])),
    client.request("metadata").then(data => data?.resourceType === "CapabilityStatement" ? data.fhirVersion : null).catch(() => null)
  ]);
  return { ...patientResult, server, version: metadata, searches: Object.fromEntries(results) };
}
