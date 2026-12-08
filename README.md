# HealthBridge

**Connecting patients, data, and healthcare.**

HealthBridge is an independent educational SMART on FHIR portal by **Yazen Jabari**, developed as part of **HL7 Break the Code Fall 2026**. Health information often lives in separate systems. HealthBridge demonstrates how an authorized application can organize patient data from a FHIR server into a readable record, trends, and an encrypted shareable summary.

[Live application](https://yazenjabari.github.io/Smart-App/) · [GitHub repository](https://github.com/yazenjabari/Smart-App)

## Try the application

1. Open the live application and select **Launch Patient Portal**. The SMART Health IT R4 sandbox opens a patient selection screen. Choose a synthetic patient, select **Login**, then select **Approve** on the authorization screen if prompted. Alternatively, open **Browse sample patients** from the landing page, allow its popup, and submit one synthetic patient.
2. After the sandbox redirects to HealthBridge, open **Overview** to see demographics, latest measurements, and the status of the FHIR requests.
3. Use **Health Records** to switch clinical resource categories and search returned records. The record table, measurement history, timeline, and Explorer offer 10, 25, or 50 entries per page. Open **Health Analytics** and choose a measurement. A plot appears when there are at least two distinct timestamps with comparable units. Use **Patient Timeline** to filter events, including records without known dates.
4. In **FHIR Explorer**, filter by resource type or search by description, ID, or code. Expand an item to see terminology and syntax-highlighted FHIR JSON. Use **Copy JSON** to copy the resource as retrieved.
5. In **Share Health Information**, review the sharing notice and select **Create Health Link**. Open the viewer, copy the viewer URL, or scan the QR code from another device. Verify that the viewer opens the same synthetic patient summary.
6. Select **Sign out** and confirm the landing page returns. The light or dark theme preference remains available the next time you visit.

## How it works

| Stage | Implementation |
| --- | --- |
| SMART launch | The browser uses `fhirclient` to authorize a public client against the sandbox. The requested scopes establish patient context and permit reads for Patient, Condition, AllergyIntolerance, MedicationRequest, Immunization, and Observation. |
| OAuth callback | The sandbox redirects to `index.html`. `FHIR.oauth2.ready()` completes the flow and supplies the patient-context client. |
| FHIR R4 retrieval | HealthBridge reads the selected Patient and issues five patient-scoped searches in parallel. It follows up to five pages per resource type and requests the server’s capability statement for the FHIR version. It distinguishes empty, limited, partial, and failed results. |
| Clinical presentation | The dashboard uses the same retrieved data for records, measurement cards, charts, the timeline, and the FHIR Explorer. LOINC identifies measurements and blood pressure components. |
| IPS document | The browser builds a FHIR document Bundle with a LOINC-coded Composition, a Patient, and sections that reference the retrieved clinical resources. |
| Encrypted sharing | The browser generates a random 256-bit key, creates a compact JWE using direct A256GCM encryption, and uploads the encrypted document to the `api.vaxx.link` demo service. The SMART Health Link carries the manifest URL and decryption key and is placed in the viewer URL fragment. The QR encodes that same viewer URL. |

The app uses HTML, CSS, JavaScript modules, GitHub Pages, SMART App Launch and OAuth 2.0, FHIR R4, LOINC, the HL7 IPS document model, and SMART Health Links. The browser loads pinned versions of `fhirclient`, `jose`, and `qrcodejs` from jsDelivr. There is no application backend, database, build step, or tracking integration. Patient data stays in memory while the dashboard is open. The SMART client uses browser session storage, which is cleared on sign-out.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Public landing page, OAuth callback, and dashboard |
| `launch.html` | Standard standalone SMART launch |
| `launch/launch.html` | Alternate sandbox patient picker |
| `assets/app.js` | Session lifecycle, views, rendering, theme, and sharing controls |
| `assets/fhir.js` | Patient read, bounded searches, and server metadata |
| `assets/clinical.js`, `assets/chart.js` | FHIR field interpretation and lightweight chart rendering |
| `assets/share.js` | IPS document generation, encryption, and hosting |
| `assets/styles.css`, `assets/logo.svg`, `assets/icons.svg` | Responsive themes and HealthBridge branding |
| `assets/interface.js`, `assets/pagination.js` | Shared theme, icons, and client-side pagination controls |
| `health.html`, `.nojekyll` | Hosting smoke check and static Pages configuration |

For GitHub Pages deployment, select **Deploy from a branch** under **Settings → Pages**, then choose **main** and **/(root)**. Keep the existing launch and callback files at the project root. For local static inspection, serve the repository over HTTP, for example with `python3 -m http.server 3000`. Sandbox sign-in also depends on the redirect URL accepted by the external sandbox.

## Known limitations

- HealthBridge is an educational demonstration for **synthetic sandbox records only**. It does not offer clinical advice or claim formal IPS conformance, production security, or HIPAA compliance.
- The app relies on external sandbox, CDN, demo hosting, and viewer availability. Anyone with a working generated link or QR code can use the key it carries to access the shared summary.
- Each clinical search requests 50 entries per page and follows up to five pages. Server paging, incomplete fields, unresolvable external references, and sparse historical data can limit what the dashboard or shared summary contains. Sharing is blocked after failed or partial reads and indicates when the page limit was reached.
- Date-only FHIR values keep their original calendar date. Timestamps are displayed in the browser’s local time zone, so another viewer using UTC or another time zone may show a different date near midnight. The Explorer and shared summary retain the original dates and offsets.
- Measurements use recorded values and units. The interface applies unit-aware display precision while the raw FHIR JSON and shared summary preserve the retrieved values. The app does not calculate missing clinical values or convert units for charting. Separate systolic and diastolic readings are paired only when their effective timestamp and encounter match unambiguously.
- The IPS builder uses the available sandbox data and a simplified Composition. It has not been validated against an IPS profile.

## Attribution

HealthBridge builds on the [HL7 Break the Code starter repository](https://github.com/samoanGuy7/Smart-App) and the prior work in this fork. The redesign used AI-assisted development with OpenAI Codex.
