import { icon } from "./interface.js";
import { paginator } from "./pagination.js";
import { retrievePatient } from "./fhir.js";
import { resourceTypes, metrics, trendData, measurementHistory, measurementNumber, measurementUnit, measurementValue, observationValue,
  capitalizeLabel, patientName, description, statusText, eventDate, dateNumber, displayDate, displayTimestamp, newestFirst, codingList } from "./clinical.js";
import { trendChart } from "./chart.js";
import { createHealthLink } from "./share.js";

const byId = id => document.getElementById(id);
const views = ["overview", "records", "analytics", "timeline", "explorer", "sharing"];
const labels = Object.fromEntries(Object.entries(resourceTypes).map(([type, spec]) => [type, spec.label]));
let record;
let histories;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function setText(id, text) {
  byId(id).textContent = text;
}

function notify(text) {
  setText("notice", text);
  byId("notice").hidden = !text;
}

function navigate(focus = false) {
  const hash = location.hash.slice(1);
  const active = views.includes(hash) ? hash : "overview";
  views.forEach(id => { byId(id).hidden = id !== active; });
  byId("portal-nav").querySelectorAll("a[href]").forEach(link => {
    if (link.hash === "#" + active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (focus && !byId("portal").hidden && (views.includes(hash) || !hash)) {
    const section = byId(active);
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start", behavior: "instant" });
  }
}

function optionList(id, items) {
  byId(id).replaceChildren(...Object.entries(items).map(([key, label]) => {
    const option = node("option", label);
    option.value = key;
    return option;
  }));
}

function installNavigation() {
  const header = document.querySelector(".top");
  const measureHeader = () => {
    document.documentElement.style.setProperty("--header-height", header.getBoundingClientRect().height + "px");
  };
  measureHeader();
  new ResizeObserver(measureHeader).observe(header);
  optionList("record-type", labels);
  optionList("timeline-type", { all: "All categories", ...labels });
  optionList("explorer-type", { all: "All resources", Patient: "Patient", ...labels });
  optionList("metric", Object.fromEntries(Object.entries(metrics).map(([key, item]) => [key, item.label])));
  const resetOn = (id, event, pager, render) => {
    byId(id).addEventListener(event, () => { pager.reset(); render(); });
  };
  resetOn("record-type", "change", pagers.records, renderRecords);
  resetOn("record-search", "input", pagers.records, renderRecords);
  resetOn("timeline-type", "change", pagers.timeline, renderTimeline);
  resetOn("explorer-type", "change", pagers.explorer, renderExplorer);
  resetOn("explorer-search", "input", pagers.explorer, renderExplorer);
  resetOn("metric", "change", pagers.analytics, renderAnalytics);
  window.addEventListener("hashchange", () => navigate(true));
  byId("portal-nav").addEventListener("click", event => {
    if (event.target.closest("a")?.hash === location.hash) navigate(true);
  });
}

function table(headers, rows) {
  const container = node("div", null, "table-wrap");
  container.tabIndex = 0;
  const element = node("table");
  const head = element.createTHead().insertRow();
  headers.forEach(label => {
    const cell = node("th", label);
    cell.scope = "col";
    head.append(cell);
  });
  const body = element.createTBody();
  rows.forEach(row => {
    const item = body.insertRow();
    row.forEach(value => {
      const cell = item.insertCell();
      cell.append(value instanceof Node ? value : (value ?? "Not available"));
    });
  });
  container.append(element);
  return container;
}

function scopeNotice(types) {
  const messages = [];
  for (const type of types) {
    const result = record.searches[type];
    if (result.status === "failed") messages.push(labels[type] + " could not be retrieved.");
    if (result.status === "partial") messages.push(labels[type] + " could only be partially retrieved.");
    if (result.status === "limited") messages.push(labels[type] + " are limited to five pages.");
  }
  return messages.join(" ");
}

function age(birthDate, endDate) {
  const complete = date => /^\d{4}-\d{2}-\d{2}$/.test(date || "") && Number.isFinite(dateNumber(date));
  if (!complete(birthDate) || !complete(endDate) || birthDate > endDate) return "Unavailable";
  const years = Number(endDate.slice(0, 4)) - Number(birthDate.slice(0, 4)) - Number(endDate.slice(5) < birthDate.slice(5));
  return years + (years === 1 ? " year" : " years");
}

function patientAge(patient) {
  if (patient.deceasedDateTime || patient.deceasedBoolean) {
    // Compare calendar dates in the recorded offset, even near midnight.
    const death = patient.deceasedDateTime?.slice(0, 10);
    const years = age(patient.birthDate, death);
    return {
      Status: "Deceased",
      ...(death ? { "Date of death": displayDate(death) } : {}),
      ...(years !== "Unavailable" ? { "Age at death": years } : {})
    };
  }
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
  return { Age: age(patient.birthDate, today) };
}

function definitionList(element, values) {
  element.replaceChildren(...Object.entries(values).map(([label, value]) => {
    const group = node("div");
    group.append(node("dt", label), node("dd", value));
    return group;
  }));
}

function renderOverview() {
  const { patient, searches } = record;
  setText("patient-name", patient ? patientName(patient) : "Patient demographics unavailable");
  if (patient) {
    definitionList(byId("demographics"), {
      "Date of birth": displayDate(patient.birthDate), ...patientAge(patient),
      Gender: capitalizeLabel(patient.gender) || "Unavailable",
      ...(patient.address?.[0]?.city ? { City: patient.address[0].city } : {})
    });
  }
  setText("measurement-heading", searches.Observation.status === "complete" ? "Latest measurements" : "Latest retrieved measurements");
  setText("measurement-status", scopeNotice(["Observation"]));
  byId("measurements").replaceChildren(...Object.entries(metrics).map(([key, metric]) => {
    const latest = histories[key].find(point => Number.isFinite(dateNumber(point.date)));
    const card = node("article", null, "card metric-card");
    const unavailable = histories[key].length ? "Undated readings only" : "No data available";
    const heading = node("h3", metric.label);
    const symbols = { bp: "pulse", heart: "pulse", height: "ruler", weight: "scale", bmi: "scale", hdl: "drop", ldl: "drop", a1c: "drop" };
    heading.prepend(icon(symbols[key]));
    const value = node("div", latest ? measurementNumber(latest, metric) : unavailable, latest ? "value" : "no-measurement");
    if (latest?.unit) value.append(latest.unit === "%" ? "" : " ", node("span", measurementUnit(latest, metric), "unit"));
    card.append(heading, value);
    if (latest) card.append(node("p", displayDate(latest.date), "muted measurement-date"));
    return card;
  }));
  const successful = Object.entries(searches).filter(([, result]) => result.status !== "failed");
  const total = Number(Boolean(patient)) + successful.reduce((count, [, result]) => count + result.resources.length, 0);
  const times = [record.retrievedAt, ...successful.map(([, result]) => result.retrievedAt)].filter(Boolean);
  const details = node("dl", null, "metrics");
  definitionList(details, {
    "SMART authorization": "Authorized patient session",
    "FHIR server": new URL(record.server).hostname === "launch.smarthealthit.org"
      ? "SMART Health IT R4 Sandbox" : new URL(record.server).hostname,
    "FHIR version": fhirVersion(record.version),
    "Resources retrieved": String(total),
    "Resource types retrieved": [patient && "Patient", ...successful.filter(([, result]) => result.resources.length).map(([type]) => type)].filter(Boolean).join(", ") || "None returned",
    "Last successful retrieval": times.length ? displayTimestamp(Math.max(...times)) : "Unavailable"
  });
  const warnings = [patient ? "" : "Patient demographics could not be retrieved.", scopeNotice(Object.keys(resourceTypes))].filter(Boolean).join(" ");
  const retrieval = !patient && !successful.length ? "Retrieval failed" : warnings ? "Retrieval incomplete" : "Connected · Retrieval complete";
  const indicator = node("p", retrieval, "status " + (warnings ? "status-attention" : "status-good"));
  indicator.prepend(icon(warnings ? "warning" : "check-circle"));
  const technical = connectionDetails(record.server, record.version);
  byId("connection").replaceChildren(indicator, details, technical);
  if (warnings) byId("connection").append(node("p", warnings, "callout"));
}

function fhirVersion(version) {
  if (!version) return "Metadata unavailable";
  return /^4\.0\.\d+$/.test(version) ? "FHIR R4 (" + version + ")" : "FHIR " + version;
}

function connectionDetails(server, version) {
  const endpoint = new URL(server);
  // The endpoint identifies the server without carrying URL credentials or query data.
  endpoint.username = "";
  endpoint.password = "";
  endpoint.search = "";
  endpoint.hash = "";
  const panel = node("details", null, "technical");
  const protocols = node("dl", null, "metrics");
  definitionList(protocols, { "Authorization protocol": "SMART on FHIR (OAuth 2.0)", "FHIR standard": fhirVersion(version) });

  const label = node("label", "FHIR server endpoint");
  const address = node("input", null, "endpoint");
  address.type = "text";
  address.value = endpoint.href;
  address.readOnly = true;
  label.append(address);

  const copy = node("button", "Copy endpoint", "secondary");
  copy.type = "button";
  copy.prepend(icon("copy"));
  const feedback = node("span", null, "muted");
  feedback.setAttribute("role", "status");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      feedback.textContent = "Endpoint copied.";
    } catch {
      address.focus();
      address.select();
      feedback.textContent = "Endpoint selected. Use your device’s copy command.";
    }
  });
  const controls = node("div", null, "endpoint-controls");
  feedback.classList.add("endpoint-feedback");
  controls.append(label, copy, feedback);
  panel.append(node("summary", "Technical details"), protocols, controls);
  return panel;
}

function statusBadge(resource) {
  const text = statusText(resource);
  if (!text) return "Not available";
  const state = resource.clinicalStatus?.coding?.[0]?.code || resource.status;
  const tone = ["resolved", "final", "completed"].includes(state) ? "status-good" : "";
  return node("span", text, "status record-status " + tone);
}

function renderRecords() {
  if (!record) return;
  const type = byId("record-type").value;
  const query = byId("record-search").value.trim().toLowerCase();
  const { resources, status } = record.searches[type];
  const matches = resources.filter(item => [description(item), statusText(item), observationValue(item)].join(" ").toLowerCase().includes(query)).sort(newestFirst);
  setText("record-status", scopeNotice([type]) || (resources.length ? matches.length + " matching records." : "The server returned no records in this category."));
  const list = byId("record-list");
  list.replaceChildren();
  const page = pagers.records.slice(matches);
  if (page.length) {
    list.append(table(["Clinical record", "Status", "Date", ...(type === "Observation" ? ["Value"] : [])],
      page.map(item => [description(item), statusBadge(item), displayDate(eventDate(item)),
        ...(type === "Observation" ? [observationValue(item) || "Unavailable"] : [])])));
  } else if (query && resources.length && status !== "failed") list.append(node("p", "No retrieved records match the search."));
}

function renderAnalytics() {
  if (!record) return;
  const key = byId("metric").value;
  const history = histories[key];
  const trend = byId("trend");
  trend.replaceChildren();
  const notice = scopeNotice(["Observation"]);
  if (!history.length) {
    pagers.analytics.slice([]);
    setText("analytics-status", notice || "No valid measurement was returned for this selection.");
    return;
  }
  const { points: comparable, exclusions } = trendData(history);
  const excluded = exclusions.length ? "Excluded from trend: " + exclusions.join(", ") + "." : "";
  const heading = !Number.isFinite(dateNumber(history[0].date)) ? "Undated measurement"
    : notice ? "Latest retrieved value" : "Latest recorded value";
  const enough = new Set(comparable.map(point => dateNumber(point.date))).size >= 2;
  setText("analytics-status", [notice, excluded, enough ? "" : "At least two distinct timestamps with comparable values are needed for a trend."].filter(Boolean).join(" "));
  const card = node("div", null, "card");
  card.append(node("h2", heading), node("p", measurementValue(history[0], metrics[key]) + " · " + displayDate(history[0].date)));
  if (enough) {
    card.append(trendChart(comparable, metrics[key]));
    if (key === "bp") {
      const legend = node("div", null, "chart-legend");
      legend.append(node("span", "Systolic", "legend-first"), node("span", "Diastolic", "legend-second"));
      card.append(legend);
    }
  }
  trend.append(card, node("h2", "Measurement history"),
    table(["Measurement date", "Recorded value"], pagers.analytics.slice(history).map(point => [displayDate(point.date), measurementValue(point, metrics[key])])));
}

function selectedTypes(id) {
  const selected = byId(id).value;
  return selected === "all" ? Object.keys(resourceTypes) : [selected];
}

function renderTimeline() {
  if (!record) return;
  const types = selectedTypes("timeline-type");
  const events = types.flatMap(type => record.searches[type].resources);
  const dated = events.filter(item => Number.isFinite(dateNumber(eventDate(item)))).sort(newestFirst);
  const undated = events.filter(item => !Number.isFinite(dateNumber(eventDate(item))));
  setText("timeline-status", scopeNotice(types) || (events.length ? events.length + " retrieved events." : "No events were returned for this selection."));
  const container = byId("events");
  container.replaceChildren();
  const page = pagers.timeline.slice([...dated, ...undated]);
  for (const [title, items] of [
    ["Dated events", page.filter(item => Number.isFinite(dateNumber(eventDate(item))))],
    ["Date unavailable", page.filter(item => !Number.isFinite(dateNumber(eventDate(item))))]
  ]) {
    if (!items.length) continue;
    const list = node("ul", null, "event-list");
    for (const resource of items) {
      const row = node("li");
      const symbols = { Observation: "pulse", Condition: "records", MedicationRequest: "records", AllergyIntolerance: "drop", Immunization: "sharing" };
      const metadata = node("span", [displayDate(eventDate(resource)), labels[resource.resourceType]].join(" · "), "muted");
      metadata.prepend(icon(symbols[resource.resourceType]));
      row.append(metadata, node("strong", description(resource)));
      const value = observationValue(resource);
      if (value) row.append(node("span", value));
      list.append(row);
    }
    container.append(node("h2", title), list);
  }
}

// JSON highlighting uses text nodes so strings from FHIR are never interpreted as HTML.
function highlightedJson(json) {
  const pre = node("pre");
  pre.tabIndex = 0;
  pre.setAttribute("aria-label", "FHIR resource JSON");
  const tokens = /"(?:\\.|[^"\\])*"(?=\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let cursor = 0;
  for (const match of json.matchAll(tokens)) {
    const token = match[0];
    const end = match.index + token.length;
    pre.append(json.slice(cursor, match.index));
    const kind = token.startsWith('"') ? (/^\s*:/.test(json.slice(end)) ? "key" : "string") : "literal";
    pre.append(node("span", token, "json-" + kind));
    cursor = end;
  }
  pre.append(json.slice(cursor));
  return pre;
}

function renderExplorer() {
  if (!record) return;
  const selected = byId("explorer-type").value;
  const types = selected === "Patient" ? [] : selectedTypes("explorer-type");
  const query = byId("explorer-search").value.trim().toLowerCase();
  const items = types.flatMap(type => record.searches[type].resources);
  if (record.patient && (selected === "all" || selected === "Patient")) items.unshift(record.patient);
  const matches = items.filter(item => [item.resourceType, item.id, description(item), ...codingList(item).flatMap(code => [code.code, code.system, code.display])]
    .join(" ").toLowerCase().includes(query));
  const patientError = !record.patient && (selected === "Patient" || selected === "all") ? "Patient demographics could not be retrieved." : "";
  setText("explorer-status", [scopeNotice(types), patientError, matches.length + " matching resources."].filter(Boolean).join(" "));
  byId("resources").replaceChildren(...pagers.explorer.slice(matches).map(item => {
    const details = node("details");
    details.className = "resource-card";
    const heading = node("summary");
    heading.append(node("strong", description(item)), node("span", item.resourceType, "status"),
      node("code", item.id || "ID unavailable"));
    details.append(heading);
    const codes = codingList(item);
    if (codes.length) {
      const list = node("ul", null, "terminology");
      codes.forEach(code => {
        const item = node("li");
        if (code.display) item.append(node("span", code.display));
        if (code.code) item.append(node("code", code.code));
        if (code.system) item.append(node("span", code.system, "muted"));
        list.append(item);
      });
      details.append(list);
    }
    details.addEventListener("toggle", () => {
      // Only serialize the resource itself; the SMART client and its state never enter the explorer.
      if (details.open && !details.querySelector("pre")) {
        const json = JSON.stringify(item, null, 2);
        const pre = highlightedJson(json);
        const copy = node("button", "Copy JSON", "secondary");
        copy.type = "button";
        copy.prepend(icon("copy"));
        const feedback = node("span", null, "muted");
        feedback.setAttribute("role", "status");
        copy.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(json);
            feedback.textContent = "JSON copied.";
          } catch {
            const range = document.createRange();
            range.selectNodeContents(pre);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            pre.focus();
            feedback.textContent = "JSON selected. Use your device’s copy command.";
          }
        });
        const actions = node("div", null, "actions");
        actions.append(copy, feedback);
        details.append(actions, pre);
      }
    });
    return details;
  }));
}

function renderSharing() {
  const unavailable = Object.values(record.searches).some(search => ["partial", "failed"].includes(search.status));
  const sandbox = new URL(record.server);
  const syntheticSource = sandbox.origin === "https://launch.smarthealthit.org" && sandbox.pathname.startsWith("/v/r4/");
  byId("share").disabled = !record.patient || unavailable || !syntheticSource;
  const coverage = scopeNotice(Object.keys(resourceTypes));
  setText("share-coverage", [coverage, !syntheticSource ? "Sharing is available only for SMART Health IT R4 sandbox records." : "",
    (!record.patient || unavailable) ? "Sharing is unavailable until the patient and clinical searches can be retrieved." : ""].filter(Boolean).join(" "));
}

function installSharing() {
  byId("share").addEventListener("click", async () => {
    const button = byId("share");
    button.disabled = true;
    byId("share-result").hidden = true;
    byId("qr").replaceChildren();
    byId("qr").hidden = true;
    byId("share-link").value = "";
    byId("viewer").removeAttribute("href");
    try {
      const summary = { patient: record.patient, server: record.server, limited: [] };
      for (const [type, { key }] of Object.entries(resourceTypes)) {
        summary[key] = record.searches[type].resources;
        if (record.searches[type].status === "limited") summary.limited.push(key);
      }
      const url = await createHealthLink(summary);
      byId("share-link").value = url;
      byId("viewer").href = url;
      byId("share-result").hidden = false;
      if (window.QRCode) {
        new window.QRCode(byId("qr"), { text: url, width: 240, height: 240, correctLevel: window.QRCode.CorrectLevel.L });
        byId("qr").hidden = false;
      }
      setText("share-status", "Health link created. Copy it or open it in the viewer." + (byId("qr").hidden ? " QR code unavailable." : " You can also scan the QR code."));
    } catch {
      setText("share-status", byId("share-result").hidden
        ? "The health link could not be created. Try again."
        : "The link is ready. The QR code could not be generated.");
    } finally {
      button.disabled = false;
    }
  });
  byId("copy").addEventListener("click", async () => {
    const input = byId("share-link");
    try {
      await navigator.clipboard.writeText(input.value);
      setText("share-status", "Viewer link copied.");
    } catch {
      input.focus();
      input.select();
      setText("share-status", "Link selected. Use your device’s copy command.");
    }
  });
}

async function start() {
  const params = new URLSearchParams(location.search);
  const callback = ["code", "error", "state"].some(key => params.has(key));
  if (callback) notify("Completing SMART sign-in…");
  if (!window.FHIR) {
    notify("The SMART client could not load. Reload this page to try again.");
    return;
  }
  let client;
  try {
    client = await window.FHIR.oauth2.ready();
    if (!client.patient.id) throw new Error("No patient context");
  } catch {
    if (callback) notify("SMART sign-in did not complete. Launch the portal to try again.");
    return;
  }
  byId("public").hidden = true;
  byId("sign-out").hidden = false;
  notify("Retrieving the authorized patient record…");
  try {
    record = await retrievePatient(client);
    histories = Object.fromEntries(Object.entries(metrics).map(([key, metric]) =>
      [key, measurementHistory(record.searches.Observation.resources, metric)]));
    renderOverview();
    renderRecords();
    renderAnalytics();
    renderTimeline();
    renderExplorer();
    renderSharing();
    byId("portal").hidden = false;
    notify("");
    navigate(views.includes(location.hash.slice(1)));
  } catch {
    notify("The patient record could not be loaded. Sign out and launch the portal to try again.");
  }
}

const pagers = {
  records: paginator(byId("records-pages"), "Records", renderRecords),
  analytics: paginator(byId("analytics-pages"), "Measurements", renderAnalytics),
  timeline: paginator(byId("timeline-pages"), "Timeline", renderTimeline),
  explorer: paginator(byId("explorer-pages"), "FHIR resources", renderExplorer)
};
installNavigation();
installSharing();
byId("sign-out").addEventListener("click", () => {
  record = null;
  histories = null;
  sessionStorage.clear();
  location.replace("./");
});
start();
