import { retrievePatient } from "./fhir.js";
import { resourceTypes, metrics, measurementHistory, measurementValue, observationValue,
  patientName, description, statusText, eventDate, dateNumber, displayDate, newestFirst, codingList } from "./clinical.js";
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

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  byId("theme").setAttribute("aria-pressed", String(dark));
}

function installTheme() {
  let preference;
  try { preference = localStorage.getItem("healthbridge-theme"); } catch {}
  setTheme(preference ? preference === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
  byId("theme").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme !== "dark";
    setTheme(dark);
    try { localStorage.setItem("healthbridge-theme", dark ? "dark" : "light"); } catch {}
  });
}

function navigate(focus = false) {
  const hash = location.hash.slice(1);
  const active = views.includes(hash) ? hash : "overview";
  views.forEach(id => { byId(id).hidden = id !== active; });
  byId("portal-nav").querySelectorAll("a").forEach(link => {
    if (link.hash === "#" + active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (focus && views.includes(hash)) byId(active).focus();
}

function optionList(id, items) {
  byId(id).replaceChildren(...Object.entries(items).map(([key, label]) => {
    const option = node("option", label);
    option.value = key;
    return option;
  }));
}

function installNavigation() {
  optionList("record-type", labels);
  optionList("timeline-type", { all: "All categories", ...labels });
  optionList("explorer-type", { all: "All resources", Patient: "Patient", ...labels });
  optionList("metric", Object.fromEntries(Object.entries(metrics).map(([key, item]) => [key, item.label])));
  byId("record-type").addEventListener("change", renderRecords);
  byId("record-search").addEventListener("input", renderRecords);
  byId("timeline-type").addEventListener("change", renderTimeline);
  byId("explorer-type").addEventListener("change", renderExplorer);
  byId("explorer-search").addEventListener("input", renderExplorer);
  byId("metric").addEventListener("change", renderAnalytics);
  window.addEventListener("hashchange", () => navigate(true));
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
    row.forEach(value => item.append(node("td", value ?? "Unavailable")));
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

function age(birthDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate || "") || !Number.isFinite(dateNumber(birthDate))) return "Unavailable";
  const today = new Date().toISOString().slice(0, 10);
  if (birthDate > today) return "Unavailable";
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - Number(today.slice(5) < birthDate.slice(5));
  return years + " years";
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
      "Date of birth": displayDate(patient.birthDate), Age: age(patient.birthDate),
      Gender: patient.gender || "Unavailable",
      ...(patient.address?.[0]?.city ? { City: patient.address[0].city } : {})
    });
  }
  setText("measurement-status", scopeNotice(["Observation"]));
  byId("measurements").replaceChildren(...Object.entries(metrics).map(([key, metric]) => {
    const latest = histories[key][0];
    const card = node("article", null, "card");
    const unavailable = searches.Observation.status === "failed" ? "Unavailable" : "No value returned";
    card.append(node("h3", metric.label), node("div", latest ? measurementValue(latest) : unavailable, "value"));
    if (latest) card.append(node("p", displayDate(latest.date), "muted"));
    return card;
  }));
  const successful = Object.entries(searches).filter(([, result]) => result.status !== "failed");
  const total = Number(Boolean(patient)) + successful.reduce((count, [, result]) => count + result.resources.length, 0);
  const times = [record.retrievedAt, ...successful.map(([, result]) => result.retrievedAt)].filter(Boolean);
  const details = node("dl", null, "metrics");
  definitionList(details, {
    "SMART authorization": "Authorized patient session",
    "FHIR server": record.server,
    "FHIR version": record.version || "Metadata unavailable",
    "Resources retrieved": String(total),
    "Types returned": [patient && "Patient", ...successful.filter(([, result]) => result.resources.length).map(([type]) => type)].filter(Boolean).join(", ") || "None returned",
    "Last successful retrieval": times.length ? new Date(Math.max(...times)).toLocaleString() : "Unavailable"
  });
  const warnings = [patient ? "" : "Patient demographics could not be retrieved.", scopeNotice(Object.keys(resourceTypes))].filter(Boolean).join(" ");
  byId("connection").replaceChildren(details);
  if (warnings) byId("connection").append(node("p", warnings, "callout"));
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
  if (matches.length) {
    list.append(table(["Clinical record", "Status", "Date", ...(type === "Observation" ? ["Value"] : [])],
      matches.map(item => [description(item), statusText(item) || "Unavailable", displayDate(eventDate(item)),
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
    setText("analytics-status", notice || "No valid measurement was returned for this selection.");
    return;
  }
  const comparable = history.filter(point => Number.isFinite(dateNumber(point.date)) && point.unitKey === history[0].unitKey).reverse();
  const enough = new Set(comparable.map(point => dateNumber(point.date))).size >= 2;
  setText("analytics-status", [notice, enough ? "" : "At least two distinct dates with comparable values are needed for a trend."].filter(Boolean).join(" "));
  const card = node("div", null, "card");
  card.append(node("h2", "Latest recorded value"), node("p", measurementValue(history[0]) + " · " + displayDate(history[0].date)));
  if (enough) {
    card.append(trendChart(comparable, metrics[key].label));
    if (key === "bp") card.append(node("p", "Solid line: systolic · Dashed line: diastolic"));
  }
  trend.append(card, node("h2", "Measurement history"),
    table(["Measurement date", "Recorded value"], history.map(point => [displayDate(point.date), measurementValue(point)])));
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
  for (const [title, items] of [["Dated events", dated], ["Date unavailable", undated]]) {
    if (!items.length) continue;
    const list = node("ul", null, "event-list");
    for (const resource of items) {
      const row = node("li");
      row.append(node("strong", description(resource)), node("span",
        [displayDate(eventDate(resource)), labels[resource.resourceType], resource.resourceType].join(" · "), "muted"));
      list.append(row);
    }
    container.append(node("h2", title), list);
  }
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
  byId("resources").replaceChildren(...matches.map(item => {
    const details = node("details");
    details.append(node("summary", description(item) + " · " + item.resourceType + " / " + (item.id || "ID unavailable")));
    const codes = codingList(item);
    if (codes.length) {
      const list = node("ul");
      codes.forEach(code => list.append(node("li", [code.display, code.code, code.system].filter(Boolean).join(" · "))));
      details.append(list);
    }
    details.addEventListener("toggle", () => {
      // Only serialize the resource itself; the SMART client and its state never enter the explorer.
      if (details.open && !details.querySelector("pre")) {
        const pre = node("pre", JSON.stringify(item, null, 2));
        pre.tabIndex = 0;
        details.append(pre);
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
      const summary = { patient: record.patient, server: record.server };
      for (const [type, { key }] of Object.entries(resourceTypes)) summary[key] = record.searches[type].resources;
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
    navigate();
    notify("");
  } catch {
    notify("The patient record could not be loaded. Sign out and launch the portal to try again.");
  }
}

installTheme();
installNavigation();
installSharing();
byId("sign-out").addEventListener("click", () => {
  record = null;
  histories = null;
  sessionStorage.clear();
  location.replace("./");
});
start();
