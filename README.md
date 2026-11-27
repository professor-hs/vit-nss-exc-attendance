# Service to the Society: Fall Semester 2026–27 – EXC Attendance Management System

**National Service Scheme (NSS) • Vellore Institute of Technology (VIT Vellore)**

A production-ready, full-stack institutional web application for VIT students and authorized NSS administrators to track, verify, manage, and export NSS EXC event attendance and credit hours.

---

## Core Architecture & Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router v6, Recharts, PapaParse, bespoke minimalist SVG icons (warm off-white `#F7F8F5` + deep NSS green `#286343` design system; Avenir Next / Helvetica Neue / System UI typography)
- **Authentication:** Firebase Authentication (Google OAuth 2.0) enforcing verified `@vitstudent.ac.in` accounts for students, separate `/admin/login` portal, and 5 server-enforced administrator roles (`Super Admin`, `NSS Admin`, `Faculty Coordinator`, `Attendance Manager`, `Read-only Admin`)
- **Database:** Firebase Firestore with strict Security Rules (`firestore.rules`) and 14 composite indexes (`firestore.indexes.json`)
- **Backend API:** 17 Netlify Functions (TypeScript + Firebase Admin SDK)
- **Public Hosting:** Netlify (`netlify.toml` with REST API rewrites, SPA routing, security headers, and immutable asset CDN caching)
- **Firebase Plan Note:** Firebase Authentication (Google OAuth) and Cloud Firestore work on the Firebase Spark (free) tier within free quotas; if scaling beyond free daily read/write quotas (e.g. 2,000–10,000+ active students), review Firebase Blaze pricing and configure Google Cloud Billing budget alerts before enabling billing.

---

## Key Security Features

1. **Dual-Layer Domain Enforcement:** Google OAuth accounts are verified server-side (`email_verified === true`) and restricted strictly to `@vitstudent.ac.in` (except server-allowlisted NSS faculty/student admins). Personal Gmail and other institutional domains are rejected.
2. **Roster-Backed Student Identity Verification:** Students cannot view arbitrary registration numbers. On first login, their entered VIT Registration Number is verified against the admin-imported `studentRoster` collection and permanently linked to their Firebase UID in a Firestore transaction.
3. **Server-Controlled Admin Authorization:** Admin privileges are determined strictly via Firebase Custom Claims (`role: 'admin'` / `admin: true`) or the server-side `ADMIN_ALLOWLIST` environment variable—never from a client-editable Firestore field.
4. **Locked-Down Firestore Security Rules:** All database mutations occur through validated Netlify Functions using the Firebase Admin SDK. Students can only read their own attendance records and published/completed events, and can never access `studentRoster`, `auditLogs`, or other students' records.
5. **Deterministic Duplicate Prevention & Authoritative Credit Hours:** Attendance documents use deterministic IDs (`{eventId}_{registrationNumber}`), never silently overwrite existing entries, and always snapshot credit hours from the Firestore event document.
6. **Audit Trail & CSV Safety:** Every admin action (event CRUD, attendance uploads, roster imports, student unlinking, policy changes) is recorded in `auditLogs`. All CSV exports neutralize Excel formula injection and include UTF-8 BOM.

---

## Scalability Architecture (2,000 to 10,000+ Students)

This system is engineered for high-volume institutional workloads (2,000–10,000+ students, 100+ events/year, 200,000+ attendance records across multiple semesters):

1. **O(1) Materialized Student Summaries (`studentSummaries/{semesterId}_{regNo}`):** Student dashboards read only the student's pre-aggregated summary document and their own cursor-paginated attendance records — never scanning full collections.
2. **High-Volume Bulk Attendance Upload with Safe Atomic Batches & Retries:** Bulk uploads (up to 15,000 students per CSV) create a tracked job in `attendanceUploads/{uploadId}` with subcollection `batches/{index}`. Each atomic Firestore `WriteBatch` processes **200 students** (`200 attendance writes + 200 studentSummary writes + 2 metadata updates = 402 writes max`, strictly under Firestore's 500-write limit). Deterministic IDs (`{eventId}_{registrationNumber}`) make every batch 100% idempotent — failed batches can be retried safely with one click without ever creating duplicates. A Netlify Background Function (`upload-attendance-background.ts`) is also included for asynchronous server execution.
3. **Cursor-Based Pagination (25–50 records/page):** Student attendance, Admin Student Records (`get-student-records`), Student Roster (`import-student-roster`), and Audit Logs (`admin-settings`) all use indexed Firestore queries with opaque Base64 cursors and Firestore `.count()` aggregations.
4. **Aggregated & Cached Admin Dashboard (`dashboardStats/{semesterId}`):** Admin KPIs and distribution charts use Firestore `.count()` aggregations, maintained event counters (`attendanceCount`, `totalHoursDistributed`), and short-lived stats caching — zero full-collection scans of `attendance`.
5. **Multi-Semester Support (`semesters/{semesterId}`):** Dedicated `semesters` collection (e.g., `fall_2026_27`, `winter_2026_27`). Previous semester data is never deleted when a new semester starts, and archiving/editing events automatically recalculates affected semester summaries while preserving historical `creditHoursSnapshot` records.

---

## Firestore Database Collections

| Collection | Document ID | Purpose |
| --- | --- | --- |
| `users` | Firebase `uid` | User profile, `role` (`student`/`admin`), `registrationNumber`, `isVerified` |
| `studentRoster` | Uppercase `registrationNumber` | Admin-managed mapping of `registrationNumber` -> `@vitstudent.ac.in` email & `linkedUid` |
| `semesters` | `semesterId` (e.g. `fall_2026_27`) | Multi-semester metadata (`semesterName`, `academicYear`, dates, `status`, `eligibleEventCount`) |
| `events` | Auto-generated `eventId` | Event details, `semesterId`, `creditHours`, `status`, maintained `attendanceCount` & `totalHoursDistributed` |
| `attendance` | `{eventId}_{registrationNumber}` | Normalized per-student-event attendance with `semesterId` & historical `creditHoursSnapshot` |
| `studentSummaries` | `{semesterId}_{registrationNumber}` | Materialized per-student, per-semester totals (`eventsAttended`, `totalCreditHours`, `attendancePercentage`) |
| `attendanceUploads` | Auto-generated `uploadId` | Bulk upload job progress tracker, batch statuses (`batches/` subcollection), and retry metadata |
| `dashboardStats` | `semesterId` / `ALL` | Cached server-aggregated Admin Dashboard metrics |
| `auditLogs` | Auto-generated `logId` | Immutable administrative and verification audit trail |
| `settings` | `attendancePolicy` | Active semester ID, calculation mode, and eligible event statuses |

---

## Serverless API Endpoints (`netlify/functions/`)

- `GET /.netlify/functions/auth-session` — Verifies Firebase ID token, domain, admin role, and returns active policy & semesters
- `POST /.netlify/functions/verify-student` — Verifies VIT Registration Number against `studentRoster` and permanently links UID
- `GET / POST /.netlify/functions/manage-semesters` — Lists, creates, updates, and activates academic semesters
- `GET /.netlify/functions/get-student-summary` — O(1) materialized student EXC summary & attendance % per semester
- `GET /.netlify/functions/get-student-attendance` — Cursor-paginated (25–50/page) attendance history for the authenticated student
- `GET /.netlify/functions/list-events` — Lists events using maintained attendee counters (zero full `attendance` scan)
- `POST /.netlify/functions/create-event` — Creates a validated event bound to `semesterId` and recalculates semester summaries
- `POST /.netlify/functions/update-event` — Updates event details and recalculates summaries if eligibility changed
- `POST /.netlify/functions/archive-event` — Archives (preserving history & recalculating summaries), restores, or safely deletes empty events
- `POST /.netlify/functions/upload-attendance` — Dry-run preview, queued job initialization, idempotent 200-record batch step execution, and safe failed-batch retry
- `POST /.netlify/functions/upload-attendance-background` — Netlify Background Function for long-running asynchronous batch processing
- `GET /.netlify/functions/get-upload-status` — Live job progress and failed batch diagnostics
- `GET /.netlify/functions/get-admin-dashboard` — Cached server-side aggregation using `.count()` queries and maintained counters
- `GET /.netlify/functions/get-student-records` — Cursor-paginated (25–50/page) indexed admin student records query
- `GET / POST /.netlify/functions/import-student-roster` — Cursor-paginated roster directory, CSV bulk import (up to 15,000 rows), and student unlinking
- `GET /.netlify/functions/export-attendance` — Scalable CSV reports (`complete`, `event-wise`, `student-wise`, `credit-summary`)
- `GET / POST /.netlify/functions/admin-settings` — Policy configuration, manual summary reconciliation, and cursor-paginated `auditLogs`

---

## Step-by-Step Setup & Public Deployment Guide

### 1. Create a Firebase Project
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a new project (e.g., `vit-nss-exc-attendance`).
2. Add a **Web App** (`</>` icon) inside Project Settings and copy the 6 web configuration values (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`).

### 2. Enable Google Authentication
1. Navigate to **Authentication → Sign-in method** and enable **Google**.
2. Set the support email and save.
3. Navigate to **Authentication → Settings → Authorized domains** and ensure the following domains are listed:
   - `localhost` (for local development)
   - Your production Netlify domain (e.g., `your-site-name.netlify.app` and any custom domain)

### 3. Create Firestore Database & Deploy Rules/Indexes
1. Navigate to **Firestore Database → Create database** (choose production mode and region `asia-south1` / Mumbai for lowest latency in Vellore).
2. Deploy `firestore.rules` and `firestore.indexes.json` using the Firebase CLI:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes
   ```

### 4. Generate Firebase Admin SDK Credentials (Server-Side)
1. In Firebase Console, go to **Project Settings → Service accounts**.
2. Click **Generate new private key** to download the JSON credentials file.
3. Extract `project_id`, `client_email`, and `private_key`.
4. **Never commit this file to Git and never put it in `VITE_` variables.**

### 5. Configure Environment Variables Locally
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in the `VITE_FIREBASE_*` client variables and the server-side `FIREBASE_*` + `ADMIN_ALLOWLIST` variables.
3. Example `ADMIN_ALLOWLIST`:
   ```env
   ADMIN_ALLOWLIST=nss.coordinator@vit.ac.in,23mid0283@vitstudent.ac.in
   ```
4. Optional: To grant Firebase Custom Claims explicitly from CLI:
   ```bash
   node scripts/set-admin-claim.mjs grant nss.coordinator@vit.ac.in
   ```
5. Optional: To replace the default NSS emblem with the official NSS logo image, place your PNG/SVG in `public/nss-logo.png` and set `VITE_NSS_LOGO_URL=/nss-logo.png`.

### 6. Run Locally with Netlify Dev (Frontend + Functions)
```bash
npm install
npx netlify-cli dev
```
This runs the Vite frontend and Netlify Functions together at `http://localhost:8888`.

### 7. Deploy Publicly to Netlify
1. Push this repository to GitHub / GitLab / Bitbucket.
2. Log in to [Netlify](https://app.netlify.com/) → **Add new site → Import an existing project**.
3. Netlify automatically detects `netlify.toml`:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
4. Open **Site configuration → Environment variables** and add all variables from `.env.example`:
   - Client variables: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
   - Server variables: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (keep `\n` newlines intact), `ADMIN_ALLOWLIST`
5. Trigger a deploy and add the live Netlify domain to **Firebase Console → Authentication → Settings → Authorized domains**.

### 8. Post-Deployment Verification Checklist
1. Sign in as an admin listed in `ADMIN_ALLOWLIST` and verify access to `/admin`.
2. Open **Import Student Roster** and import a CSV with `registration_number,email` (using `@vitstudent.ac.in` emails).
3. Open **Manage Events**, create and publish an event (e.g., `Blood Donation Camp`, `3` EXC credit hours).
4. Open **Upload Attendance**, test both manual entry and CSV upload, inspect the preview counts, and confirm upload.
5. Sign in with a student `@vitstudent.ac.in` account, verify their registration number on `/verify`, and confirm their dashboard dynamically reflects the uploaded attendance and credit hours.
6. Attempt sign-in with a personal `@gmail.com` account and confirm rejection with `"Access restricted. Please sign in using your official VIT student email ID."`.

---

## Scripts

- `npm run dev` — Start Vite frontend dev server
- `npm run build` — Type-check and build production bundle to `dist/`
- `npm run typecheck` — Type-check both frontend (`tsconfig.json`) and Netlify Functions (`tsconfig.functions.json`)
- `npm test` — Run unit & UI test suite with Vitest
