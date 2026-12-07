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

export function statusText(resource) {
  return codeText(resource.clinicalStatus) || resource.status || "";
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

export function displayDate(date) {
  if (!Number.isFinite(dateNumber(date))) return "Date unavailable";
  if (date.length < 10) return date;
  return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(date.slice(0, 10)));
}

export function newestFirst(a, b) {
  return (dateNumber(eventDate(b)) || -Infinity) - (dateNumber(eventDate(a)) || -Infinity);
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
  ldl: { label: "LDL cholesterol", code: "13457-7", alternatives: ["18262-6", "13457-7"] }
};

const invalidStatuses = new Set(["cancelled", "entered-in-error", "registered", "unknown"]);

function matches(concept, codes) {
  return concept?.coding?.some(coding => coding.system === "http://loinc.org" && codes.includes(coding.code));
}

function quantity(value) {
  if (!Number.isFinite(value?.value)) return null;
  return { value: value.value, unit: value.unit || value.code || "", unitKey: value.code || value.unit || "" };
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
      points.push({ ...systolic, second: diastolic.value, date });
      continue;
    }
    const value = quantity(observation.valueQuantity);
    const kind = matches(observation.code, ["8480-6"]) ? "systolic" : matches(observation.code, ["8462-4"]) ? "diastolic" : "";
    if (!value || !kind || !observation.effectiveDateTime?.includes("T")) continue;
    const key = JSON.stringify([observation.effectiveDateTime, observation.encounter?.reference || ""]);
    const pair = separate.get(key) || { date, systolic: [], diastolic: [] };
    pair[kind].push(value);
    separate.set(key, pair);
  }
  for (const pair of separate.values()) {
    if (pair.systolic.length !== 1 || pair.diastolic.length !== 1) continue;
    const [systolic] = pair.systolic;
    const [diastolic] = pair.diastolic;
    if (systolic.unitKey === diastolic.unitKey) points.push({ ...systolic, second: diastolic.value, date: pair.date });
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
  return points.sort((a, b) => (dateNumber(b.date) || -Infinity) - (dateNumber(a.date) || -Infinity));
}

export function measurementValue(point) {
  return [point.second === undefined ? point.value : point.value + "/" + point.second, point.unit].filter(value => value !== "").join(" ");
}

export function observationValue(item) {
  const value = quantity(item.valueQuantity);
  if (value) return measurementValue(value);
  return item.valueString || codeText(item.valueCodeableConcept)
    || item.component?.map(component => {
      const part = quantity(component.valueQuantity);
      return part ? codeText(component.code) + ": " + measurementValue(part) : "";
    }).filter(Boolean).join(" · ") || "";
}
