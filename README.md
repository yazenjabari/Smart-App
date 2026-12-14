# HealthBridge

**Connecting patients, data, and healthcare.**

HealthBridge is a patient-facing educational portal by **Yazen Jabari** for the **HL7 Break the Code Fall 2026 FHIR App Builder Credential**. Patients can review a synthetic health record, follow measurements over time, inspect the underlying FHIR data and share an encrypted summary for intake.

**Use synthetic SMART Health IT patients only.** This demonstration provides no medical advice.

## Live application and repository

[Open HealthBridge](https://yazenjabari.github.io/Smart-App/) · [View the source on GitHub](https://github.com/yazenjabari/Smart-App)

## Launch instructions

### Standard patient standalone launch

1. Open [the live application](https://yazenjabari.github.io/Smart-App/) and select **Launch Patient Portal**.
2. Choose a synthetic patient from the SMART Health IT R4 sandbox dropdown.
3. Select **Login** on the demonstration screen. No real password is needed.
4. Review the permissions and select **Approve** if prompted.
5. Wait for the browser to return to HealthBridge and load **Overview**.

### Browse sample patients alternative

1. On the [landing page](https://yazenjabari.github.io/Smart-App/), select **Browse sample patients**.
2. On **Choose a patient**, select **Browse patients** and allow the popup.
3. Use the selection box beside one synthetic patient and select **OK**.
4. The sandbox skips the standard patient dropdown. Select **Approve** if prompted and wait for **Overview**.

### Public SMART configuration

No manual launcher configuration, developer account or secret is required for either path.

| Setting | Default |
| --- | --- |
| Launch | Patient standalone, SMART Health IT R4 simulation |
| FHIR base | `https://launch.smarthealthit.org/v/r4/sim/{base64url-options}/fhir` |
| Public client ID | `my_web_app` |
| Callback | `https://yazenjabari.github.io/Smart-App/index.html` |
| Permissions | Patient context, identity and six patient read scopes listed under Requirement 3 |

### Expected successful result

Overview shows the selected patient, available measurements and **Interoperability status**. Check the FHIR version (4.0.0 in the tested sandbox), resource count and coverage warnings. A successful sign-in can still yield incomplete records. Use **Sign out** before switching patients.

## Requirement 1 — Working app and clear purpose

Patients can inspect the information behind a summary before sharing it. Try searching Health Records for a condition, selecting blood pressure in Health Analytics and looking up a LOINC code such as `8302-2` in FHIR Explorer. Available data varies by patient.

The [starter](https://github.com/samoanGuy7/Smart-App) already provided SMART launch, clinical reads, a basic summary, encryption, link creation and QR generation. HealthBridge adds a six-view portal, retrieval status and bounded paging, searchable records, measurement interpretation, charts, a timeline, resource inspection, theme controls and sharing safeguards.

## Requirement 2 — FHIR data retrieval and use

[retrievePatient() and searchPatient()](assets/fhir.js) use the authorized client's server URL (`{iss}`) and `client.patient.id` (`{id}`). The Patient read, five searches and metadata request run concurrently. Each row below is a GET relative to `{iss}/`.

| Request | Relationship and purpose |
| --- | --- |
| `Patient/{id}` | Selected patient, read with `client.patient.read()` |
| `Condition?patient={id}&_count=50` | Subject's problems |
| `AllergyIntolerance?patient={id}&_count=50` | Patient's allergy records |
| `MedicationRequest?patient={id}&_count=50` | Subject's medication orders |
| `Immunization?patient={id}&_count=50` | Patient's vaccination records |
| `Observation?patient={id}&_count=50` | Subject's measurements and results |
| `metadata` | Server CapabilityStatement and its `fhirVersion` |

Before authorization, the [alternative picker](launch/launch.html) also requests `GET https://r4.smarthealthit.org/Patient/{id}` for a name preview. The portal uses the authorized context for its own reads.

Each search follows the server's next link within the FHIR base, checks for repeated URLs and deduplicates IDs. Five pages at the requested size normally yield up to 250 entries per type. Server page sizes can differ. Searches request no particular sort order. A **limited** search still had another page. A request failure after some records yields **partial**, while **failed** means no usable records were obtained. A **complete** search can return zero records.

[The portal](assets/app.js) uses one in-memory record across views.

| View | Use of retrieved data |
| --- | --- |
| Overview | Patient demographics, latest dated measurements, counts, metadata and coverage |
| Health Records | Category selection and description, status and value search within a category |
| Health Analytics | Observation history and time-based SVG trends |
| Patient Timeline | Clinical events across five categories, with undated events last |
| FHIR Explorer | Patient and clinical resources searchable by type, description, ID and selected coding fields |
| Share Health Information | Patient and full retrieved clinical resources, independent of screen filters |

Records, history, timeline and Explorer paginate locally at 10, 25 or 50 entries. Switching pages does not request more server data.

## Requirement 3 — SMART workflow and settings

### 1. Launch type

[Launch Patient Portal](launch.html) starts a standalone patient launch without an EHR launch token. The sandbox selects the patient during sign-in. [Browse patients](launch/launch.html) uses a popup and passes the selected ID into the simulation.

### 2. FHIR server base URL and discovery

The standard launch constructs `sandboxIss` from these options.

```js
var launchOptions = [
  3, "", "", "AUTO",
  0, 0, 0,
  "", "", "", "", "", "", "",
  0, 1, ""
];
```

The launch page encodes the JSON array as unpadded base64url in the public base URL above. Mode 3 selects patient standalone. The alternative sets the second element to the patient ID and the fifth to 1 to skip login. The library also honors an incoming `iss` query parameter.

The SMART client looks up `GET {iss}/.well-known/smart-configuration` for the authorization and token endpoints and supports discovery from CapabilityStatement security extensions. The tested simulator advertises sibling `/auth/authorize` and `/auth/token` paths under the simulation URL.

### 3. Client ID

`my_web_app` identifies a public browser client. Anyone can see this identifier. HealthBridge embeds no confidential client secret. A runtime access token authorizes FHIR requests.

### 4. Requested scopes

| Scope | Purpose |
| --- | --- |
| `launch/patient` | Establish the selected patient context |
| `openid` | Request OpenID Connect identity functionality |
| `fhirUser` | Request the signed-in user's FHIR identity |
| `patient/Patient.read` | Read demographics |
| `patient/AllergyIntolerance.read` | Read allergy records |
| `patient/Condition.read` | Read conditions |
| `patient/MedicationRequest.read` | Read medication orders |
| `patient/Immunization.read` | Read immunizations |
| `patient/Observation.read` | Read measurements and results |

The portal relies on patient context and clinical reads. It does not directly display the user's OpenID identity. The server may grant fewer scopes. HealthBridge reports retrieval failures without comparing the granted and requested scope lists. No clinical write or offline access is requested.

### 5. Redirect URI

The primary launch uses `index.html` and the nested picker uses `../index.html`. Both resolve to the public callback above. The authorization server sends the browser there with the authorization result.

### 6. Starting authorization

[launch.html](launch.html) supplies the configuration.

```js
FHIR.oauth2.authorize({
  clientId: "my_web_app",
  scope: "launch/patient openid fhirUser patient/Patient.read patient/AllergyIntolerance.read patient/Condition.read patient/MedicationRequest.read patient/Immunization.read patient/Observation.read",
  redirectUri: "index.html",
  iss: sandboxIss
})
```

The library discovers endpoints, stores launch state, sends a state key and redirects the browser. With the sandbox's advertised S256 support, the library generates a PKCE verifier and sends its challenge.

### 7. Completing authorization

In [start()](assets/app.js), HealthBridge calls the library and checks the resulting context.

```js
client = await window.FHIR.oauth2.ready();
if (!client.patient.id) throw new Error("No patient context");
```

The library uses state to recover the launch session. It exchanges a new authorization code at the token endpoint using the callback URI, public client ID and PKCE verifier when applicable. It can also restore an existing session. The client manages the returned access token and applies Bearer authorization to FHIR requests. HealthBridge then calls `retrievePatient(client)` and renders the views.

## Requirement 4 — Accurate and understandable information

- An empty allergy search means no records were returned. It cannot establish absence of allergies. Missing fields and failed or incomplete searches have separate messages.
- Deceased patients show their status. Age at death requires complete birth and death dates. A death timestamp uses its recorded calendar date for this calculation.
- [Clinical processing](assets/clinical.js) identifies blood pressure, heart rate, height, weight, BMI, HDL, LDL and HbA1c using LOINC. Separate blood pressure readings require exactly one of each component at the same timestamp with a matching nonempty encounter reference and matching unit key.
- Display rounding depends on the unit. Bounded results keep their comparators. Charts require two distinct timestamps and use the most recent dated exact reading with a known unit to select the unit group. Exclusions are reported. No unit conversion or missing-value estimation occurs.
- Date-only values keep their calendar date. Clinical timestamps generally display in local time. Timeline dates may reflect onset, measurement, issuance, prescription, vaccination or recording. Undated readings remain in history.
- Explorer displays and copies retrieved FHIR resource JSON. Parsing and serialization can change whitespace and number formatting. Dashboard rounding does not alter the underlying resource objects.

## Requirement 5 — Responsible development

A review of the tracked repository files on December 14, 2026 found no hardcoded private credentials, access tokens or patient records. The SMART client ID is public configuration.

Clinical resources are held in browser memory. The SMART client stores authorization state in session storage. **Sign out** clears the tab's session storage for this origin and returns to the landing page. The theme preference remains in local storage. Sign-out does not revoke server tokens or invalidate shared links.

The interface renders clinical strings as text and escapes resource-derived text in generated XHTML. Treat copied JSON, endpoints, QR codes and viewer links as sensitive. A simulation URL can encode the selected synthetic patient ID. Never use this demonstration for real records.

## Requirement 6 — Kill the Clipboard

A patient can provide information already in their record instead of repeatedly transcribing it onto intake forms. The recipient can review a portable summary. Automatic intake form completion and receiving EHR import are outside this workflow.

1. Open **Share Health Information** and read the coverage and privacy notices. Sharing requires a Patient and the SMART Health IT R4 sandbox. Failed or partial clinical searches block creation. Limited searches are identified in the document title, Composition narrative and affected sections.
2. Select **Create Health Link**. [ipsBundle()](assets/share.js) creates an IPS-style R4 document Bundle with a UUID identifier, timestamp and a first-entry Composition (LOINC `60591-5`). It includes the Patient and references problems, allergies, medication requests, immunizations and results. Sections include XHTML narratives. Empty sections record unavailable information with `emptyReason`.
3. The browser generates 32 random bytes via Web Crypto. [createHealthLink()](assets/share.js) encrypts the serialized document locally with compact JWE (`dir`, `A256GCM`, `application/fhir+json`).
4. A POST to `https://api.vaxx.link/api/shl` creates a demo link. A second POST to `/api/shl/{id}/file` uploads the encrypted JWE using the service's management credential.
5. The app base64url-encodes a JSON payload containing the manifest URL, key and label. It prefixes the result with `shlink:/` and puts it after `https://viewer.tcpdev.org/shlink.html#`. The QR code encodes that same viewer URL.
6. Open the viewer, copy the link or scan the QR. A compatible viewer should retrieve the manifest and encrypted file and decrypt locally using the fragment key. Verify the recipient's patient and results against the portal before relying on the demonstration.

**Anyone with the link or QR may read the summary.** Full retrieved resources may include addresses, identifiers, extensions and other details absent from the dashboard. The external viewer can read the key. HealthBridge provides no passcode, expiration setting or revocation control.

## Architecture and project files

```mermaid
flowchart TD
    A[Patient chooses launch route] --> B[SMART client discovery and authorization]
    B --> C[Sandbox patient context and consent]
    C --> D[Callback and token exchange]
    D --> E[Patient read, clinical searches and metadata]
    E --> F[Dashboard, records, analytics, timeline and Explorer]
    E --> G[IPS-style document with coverage]
    G --> H[Browser JWE encryption]
    H --> I[Encrypted file on SHL service]
    H --> J[Viewer link and QR with key in fragment]
    J --> K[Recipient viewer]
    I -->|Manifest and encrypted file| K
    K --> L[Local decryption and review]
```

| Path | Responsibility |
| --- | --- |
| `index.html`, `assets/app.js` | Landing page, callback, session lifecycle, views and sharing controls |
| `launch.html`, `launch/launch.html` | Standard launch and alternate picker |
| `assets/fhir.js` | Patient read, bounded searches and metadata |
| `assets/clinical.js`, `assets/chart.js` | Clinical interpretation and SVG trends |
| `assets/share.js` | Document generation, encryption and hosting |
| `assets/interface.js`, `assets/pagination.js` | Themes, icons and local paging |
| `assets/styles.css`, `assets/logo.svg`, `assets/icons.svg` | Responsive styles and branding |
| `health.html` | Static website availability check only |
| `.nojekyll`, `.gitattributes` | Static hosting and Git configuration |
| `prompts/observations-and-ui.md` | Inherited instructional prompt describing an earlier development stage |

GitHub Pages publishes the root of `main`. For local static inspection run `python3 -m http.server 3000`. SMART sign-in depends on sandbox acceptance of the callback URL.

## Dependencies and external services

No build step, application backend or database is required. jsDelivr serves `fhirclient@3.0.1` for SMART, `jose@4.15.5` for JWE and `qrcodejs@1.0.0` for QR generation. The app depends on `launch.smarthealthit.org`, the alternative picker at `patient-browser.smarthealthit.org`, the public R4 lookup at `r4.smarthealthit.org`, the demo host at `api.vaxx.link` and the viewer at `viewer.tcpdev.org`.

## Manual end-to-end verification

On December 14, 2026, after [PR #6](https://github.com/yazenjabari/Smart-App/pull/6) was merged and deployed to GitHub Pages, manual testing with synthetic patients confirmed that both the standard SMART login and the alternative patient picker worked. Patient switching and all six portal sections passed.

The external SMART Health Link viewer successfully retrieved, decrypted and displayed the shared summary. Scanning the QR code with a physical device also worked. Sharing was verified for a patient whose records reached the five-page retrieval limit.

## Known limitations

- Server paging can omit newer records. Medication orders do not establish current use. External references may remain unresolved.
- The simplified document has not undergone formal IPS profile validation.
- External services can change or become unavailable. This educational implementation makes no production security, clinical validation or HIPAA compliance claims.

## Standards and references

[SMART App Launch](https://hl7.org/fhir/smart-app-launch/) · [SMART JavaScript client](https://docs.smarthealthit.org/client-js/) · [FHIR R4 documents](https://hl7.org/fhir/R4/documents.html) · [Bundle constraints](https://hl7.org/fhir/R4/bundle.html#invs) · [Composition](https://hl7.org/fhir/R4/composition.html) · [IPS](https://hl7.org/fhir/uv/ips/) · [SMART Health Links](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) · [LOINC](https://loinc.org/)

## Attribution and acknowledgments

HealthBridge builds on the [HL7 Break the Code starter repository](https://github.com/samoanGuy7/Smart-App) and prior work in this fork. Yazen Jabari developed this independent educational portal with AI assistance from OpenAI Codex.
