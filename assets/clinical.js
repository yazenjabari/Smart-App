export const resourceTypes = {
  Condition: { label: "Conditions", key: "problems" },
  AllergyIntolerance: { label: "Allergies and intolerances", key: "allergies" },
  MedicationRequest: { label: "Medication requests", key: "medications" },
  Immunization: { label: "Immunizations", key: "immunizations" },
  Observation: { label: "Observations", key: "results" }
};

export function codeText(concept) {
  return concept?.text || concept?.coding?.[0]?.display || concept?.coding?.[0]?.code || "";
}

export function patientName(patient) {
  const name = patient.name?.find(item => item.use === "official") || patient.name?.[0];
  return name?.text || [...(name?.given || []), name?.family].filter(Boolean).join(" ") || "Name unavailable";
}

export function description(resource) {
  return resource.resourceType === "Patient" ? patientName(resource)
    : codeText(resource.code || resource.vaccineCode || resource.medicationCodeableConcept)
      || resource.medicationReference?.display || resource.resourceType;
}

export function capitalizeLabel(value) {
  return value ? value[0].toLocaleUpperCase() + value.slice(1) : "";
}

export function statusText(resource) {
  return capitalizeLabel(codeText(resource.clinicalStatus) || resource.status || "");
}

export function eventDate(resource) {
  switch (resource.resourceType) {
    case "Observation": return resource.effectiveDateTime || resource.effectivePeriod?.start || resource.effectiveInstant || resource.issued;
    case "Condition": return resource.onsetDateTime || resource.onsetPeriod?.start || resource.recordedDate;
    case "MedicationRequest": return resource.authoredOn;
    case "Immunization": return resource.occurrenceDateTime;
    case "AllergyIntolerance": return resource.onsetDateTime || resource.onsetPeriod?.start || resource.recordedDate;
  }
}

export function dateNumber(date) {
  return date ? Date.parse(date) : NaN;
}

const dateOptions = { year: "numeric", month: "short", day: "numeric" };

export function displayDate(date) {
  if (!Number.isFinite(dateNumber(date))) return "Date unavailable";
  if (date.length < 10) return date;
  // A calendar date has no time zone. A timestamp describes an instant.
  const calendarDate = date.length === 10;
  return new Intl.DateTimeFormat(undefined, {
    ...dateOptions,
    ...(calendarDate ? { timeZone: "UTC" } : {})
  }).format(new Date(date));
}

export function displayTimestamp(timestamp) {
  const date = new Intl.DateTimeFormat(undefined, dateOptions).format(timestamp);
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(timestamp);
  return date + " · " + time;
}

export function newestFirst(a, b) {
  const aDate = dateNumber(eventDate(a));
  const bDate = dateNumber(eventDate(b));
  return (Number.isFinite(bDate) ? bDate : -Infinity) - (Number.isFinite(aDate) ? aDate : -Infinity);
}

export function codingList(resource) {
  return [resource.code, resource.vaccineCode, resource.medicationCodeableConcept, resource.clinicalStatus,
    ...(resource.component || []).map(component => component.code)]
    .flatMap(concept => concept?.coding || []);
}

export const metrics = {
  bp: { label: "Blood pressure", code: "85354-9" },
  heart: { label: "Heart rate", code: "8867-4" },
  height: { label: "Height", code: "8302-2" },
  weight: { label: "Weight", code: "29463-7" },
  bmi: { label: "BMI", code: "39156-5" },
  hdl: { label: "HDL cholesterol", code: "2085-9" },
  ldl: { label: "LDL cholesterol", code: "13457-7", alternatives: ["18262-6", "13457-7"] },
  a1c: { label: "HbA1c", code: "4548-4", alternatives: ["4548-4", "17856-6", "59261-8"] }
};

const invalidStatuses = new Set(["cancelled", "entered-in-error", "registered", "unknown"]);

function matches(concept, codes) {
  return concept?.coding?.some(coding => coding.system === "http://loinc.org" && codes.includes(coding.code));
}

function quantity(value) {
  if (!Number.isFinite(value?.value)) return null;
  const unit = value.unit?.trim() || value.code?.trim() || "";
  return { value: value.value, comparator: value.comparator || "", unit, unitKey: value.code?.trim() || unit };
}

// Pair separate blood pressure readings only when they share a precise timestamp
// and encounter and there is exactly one systolic and one diastolic value.
function bloodPressure(observations) {
  const points = [];
  const separate = new Map();
  for (const observation of observations) {
    const date = eventDate(observation);
    const systolic = quantity(observation.component?.find(item => matches(item.code, ["8480-6"]))?.valueQuantity);
    const diastolic = quantity(observation.component?.find(item => matches(item.code, ["8462-4"]))?.valueQuantity);
    if (systolic && diastolic && systolic.unitKey === diastolic.unitKey) {
      points.push({ ...systolic, second: diastolic.value, secondComparator: diastolic.comparator, date });
      continue;
    }
    const value = quantity(observation.valueQuantity);
    const kind = matches(observation.code, ["8480-6"]) ? "systolic" : matches(observation.code, ["8462-4"]) ? "diastolic" : "";
    if (!value || !kind || !observation.effectiveDateTime?.includes("T")) continue;
    const encounter = observation.encounter?.reference?.trim();
    if (!encounter || !Number.isFinite(dateNumber(observation.effectiveDateTime))) continue;
    const key = JSON.stringify([observation.effectiveDateTime, encounter]);
    const pair = separate.get(key) || { date, systolic: [], diastolic: [] };
    pair[kind].push(value);
    separate.set(key, pair);
  }
  for (const pair of separate.values()) {
    if (pair.systolic.length !== 1 || pair.diastolic.length !== 1) continue;
    const [systolic] = pair.systolic;
    const [diastolic] = pair.diastolic;
    if (systolic.unitKey === diastolic.unitKey) points.push({ ...systolic, second: diastolic.value, secondComparator: diastolic.comparator, date: pair.date });
  }
  return points;
}

export function measurementHistory(observations, metric) {
  const valid = observations.filter(item => !invalidStatuses.has(item.status));
  const points = metric === metrics.bp ? bloodPressure(valid) : valid
    .filter(item => matches(item.code, metric.alternatives || [metric.code]))
    .flatMap(item => {
      const value = quantity(item.valueQuantity);
      return value ? [{ ...value, date: eventDate(item) }] : [];
    });
  const time = point => Number.isFinite(dateNumber(point.date)) ? dateNumber(point.date) : -Infinity;
  return points.sort((a, b) => time(b) - time(a));
}

// Precision rules apply to display strings only, once the unit is known.
export function formatMeasurement(value, point, metric) {
  const unit = point.unitKey.toLowerCase();
  let decimals;
  if (["bpm", "beats/min", "{beats}/min", "mmhg", "mm[hg]", "/min"].includes(unit)) decimals = 0;
  if (["cm", "kg", "kg/m2", "kg/m²", "kg/m^2"].includes(unit)) decimals = 1;
  if (metric === metrics.height && unit === "m") decimals = 2;
  if ([metrics.hdl, metrics.ldl].includes(metric)) {
    if (unit === "mg/dl") decimals = 1;
    if (unit === "mmol/l") decimals = 2;
  }
  if (metric === metrics.a1c && unit === "%") decimals = 1;
  if (decimals === undefined) {
    return new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6, useGrouping: false }).format(value);
  }
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false
  }).format(value);
}

export function trendData(history) {
  const exact = history.filter(point => !point.comparator && !point.secondComparator);
  const dated = exact.filter(point => Number.isFinite(dateNumber(point.date)));
  const unit = dated.find(point => point.unitKey)?.unitKey;
  const points = dated.filter(point => unit && point.unitKey === unit).reverse();
  const exclusions = [];
  if (exact.length < history.length) exclusions.push("bounded values");
  if (dated.length < exact.length) exclusions.push("undated readings");
  if (points.length < dated.length) exclusions.push("missing or different units");
  return { points, exclusions };
}

export function measurementNumber(point, metric) {
  const first = point.comparator ? point.comparator + point.value : formatMeasurement(point.value, point, metric);
  if (point.second === undefined) return first;
  const second = point.secondComparator ? point.secondComparator + point.second : formatMeasurement(point.second, point, metric);
  return first + "/" + second;
}

export function measurementUnit(point, metric) {
  if (metric === metrics.heart && ["/min", "{beats}/min", "beats/min", "bpm"].includes(point.unitKey.toLowerCase())) {
    return "bpm";
  }
  const labels = { "mm[hg]": "mmHg", "kg/m2": "kg/m²", "kg/m^2": "kg/m²" };
  return labels[point.unit.toLowerCase()] || point.unit;
}

export function measurementValue(point, metric) {
  const value = measurementNumber(point, metric);
  const unit = measurementUnit(point, metric);
  if (unit === "%") return value + unit;
  return [value, unit].filter(Boolean).join(" ");
}

export function observationValue(item) {
  const metric = Object.values(metrics).find(candidate => matches(item.code, candidate.alternatives || [candidate.code]));
  const value = quantity(item.valueQuantity);
  if (value) return observationQuantity(item.code, item.valueQuantity, value, metric);
  return item.valueString || codeText(item.valueCodeableConcept)
    || item.component?.map(component => {
      const part = quantity(component.valueQuantity);
      return part ? codeText(component.code) + ": " + observationQuantity(component.code, component.valueQuantity, part, metric) : "";
    }).filter(Boolean).join(" · ") || "";
}

function observationQuantity(code, source, point, metric) {
  // LOINC 72514-3 explicitly identifies a 0–10 verbal numeric pain rating.
  if (matches(code, ["72514-3"]) && !source.comparator && point.value >= 0 && point.value <= 10) {
    const score = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, useGrouping: false }).format(point.value);
    return score + " / 10";
  }
  return measurementValue(point, metric);
}
