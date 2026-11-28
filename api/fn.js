// shared/roles.ts
var ADMIN_ROLE_LABELS = {
  super_admin: "Admin (Full Access)",
  editor: "Editor (Edit Access)",
  nss_admin: "NSS Admin",
  faculty_coordinator: "Faculty Coordinator",
  attendance_manager: "Attendance Manager",
  read_only_admin: "Viewer (Read-Only)"
};
var ROLE_PERMISSIONS = {
  super_admin: /* @__PURE__ */ new Set([
    "view_dashboard",
    "manage_events",
    "upload_attendance",
    "view_students",
    "import_roster",
    "unlink_student",
    "manage_semesters",
    "export_reports",
    "view_audit_logs",
    "manage_settings"
  ]),
  editor: /* @__PURE__ */ new Set([
    "view_dashboard",
    "manage_events",
    "upload_attendance",
    "view_students",
    "import_roster",
    "unlink_student",
    "manage_semesters",
    "export_reports",
    "view_audit_logs"
  ]),
  nss_admin: /* @__PURE__ */ new Set([
    "view_dashboard",
    "manage_events",
    "upload_attendance",
    "view_students",
    "import_roster",
    "unlink_student",
    "manage_semesters",
    "export_reports",
    "view_audit_logs"
  ]),
  faculty_coordinator: /* @__PURE__ */ new Set([
    "view_dashboard",
    "manage_events",
    "upload_attendance",
    "view_students",
    "export_reports",
    "view_audit_logs"
  ]),
  attendance_manager: /* @__PURE__ */ new Set([
    "view_dashboard",
    "upload_attendance",
    "view_students"
  ]),
  read_only_admin: /* @__PURE__ */ new Set([
    "view_dashboard",
    "view_students",
    "export_reports",
    "view_audit_logs"
  ])
};
function isValidAdminRole(value) {
  return Boolean(value && value in ROLE_PERMISSIONS);
}
function hasAdminPermission(role, permission) {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

// shared/validation.ts
var ALLOWED_VIT_EMAIL_DOMAINS = ["@vitstudent.ac.in", "@vit.ac.in"];
var VIT_REG_NO_REGEX = /^[0-9]{2}[A-Z]{3}[0-9]{4}$/;
var SEMESTER_ID_REGEX = /^[a-z0-9_]{3,40}$/;
var EVENT_STATUSES = [
  "Draft",
  "Published",
  "Completed",
  "Archived"
];
var SEMESTER_STATUSES = [
  "Active",
  "Upcoming",
  "Completed",
  "Archived"
];
function normalizeRegistrationNumber(input) {
  return input.trim().toUpperCase();
}
function isValidVitRegistrationNumber(input) {
  const normalized = normalizeRegistrationNumber(input);
  return VIT_REG_NO_REGEX.test(normalized);
}
function normalizeEmail(email) {
  return email.trim().toLowerCase();
}
function isValidVitStudentEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.includes(" ")) return false;
  const parts = normalized.split("@");
  if (parts.length !== 2) return false;
  const [localPart, domainPart] = parts;
  if (!localPart || localPart.length < 2) return false;
  return ALLOWED_VIT_EMAIL_DOMAINS.includes(`@${domainPart}`);
}
function normalizeSemesterId(input) {
  return input.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
function isValidSemesterId(semesterId) {
  return SEMESTER_ID_REGEX.test(semesterId);
}
function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = /* @__PURE__ */ new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().startsWith(dateStr);
}
function isValidTime(timeStr) {
  if (!timeStr) return true;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}
function buildAttendanceDocId(eventId, registrationNumber) {
  const cleanEventId = eventId.trim();
  const cleanRegNo = normalizeRegistrationNumber(registrationNumber);
  return `${cleanEventId}_${cleanRegNo}`;
}
function buildStudentSummaryDocId(semesterId, registrationNumber) {
  const cleanSem = semesterId.trim().toLowerCase();
  const cleanRegNo = normalizeRegistrationNumber(registrationNumber);
  return `${cleanSem}_${cleanRegNo}`;
}
function chunkArray(items, chunkSize) {
  if (chunkSize <= 0) throw new Error("chunkSize must be positive.");
  const chunks = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}
function validateEventPayload(input) {
  const errors = [];
  const eventName = (input.eventName ?? "").trim();
  const description = (input.description ?? "").trim();
  const eventDate = (input.eventDate ?? "").trim();
  const startTime = (input.startTime ?? "").trim();
  const endTime = (input.endTime ?? "").trim();
  const venue = (input.venue ?? "").trim();
  const category = (input.category ?? "Community Service").trim() || "Community Service";
  const semesterId = (input.semesterId ?? "fall_2026_27").trim().toLowerCase() || "fall_2026_27";
  const semester = (input.semester ?? "Fall Semester 2026\u201327").trim() || "Fall Semester 2026\u201327";
  const notes = (input.notes ?? "").trim();
  const creditHours = Number(input.creditHours);
  const status = (input.status ?? "Draft").trim();
  if (!eventName || eventName.length < 3) {
    errors.push("Event name is required and must be at least 3 characters.");
  } else if (eventName.length > 150) {
    errors.push("Event name must not exceed 150 characters.");
  }
  if (!eventDate || !isValidIsoDate(eventDate)) {
    errors.push("A valid event date (YYYY-MM-DD) is required.");
  }
  if (!Number.isFinite(creditHours) || creditHours <= 0 || creditHours > 100) {
    errors.push("EXC credit hours must be a positive number between 0.5 and 100.");
  }
  if (startTime && !isValidTime(startTime)) {
    errors.push("Start time must be in HH:MM (24-hour) format.");
  }
  if (endTime && !isValidTime(endTime)) {
    errors.push("End time must be in HH:MM (24-hour) format.");
  }
  if (startTime && endTime && isValidTime(startTime) && isValidTime(endTime) && endTime <= startTime) {
    errors.push("End time must be later than start time.");
  }
  if (!EVENT_STATUSES.includes(status)) {
    errors.push(`Event status must be one of: ${EVENT_STATUSES.join(", ")}.`);
  }
  if (!isValidSemesterId(semesterId)) {
    errors.push("A valid semester ID (e.g., fall_2026_27) is required.");
  }
  if (description.length > 2e3) {
    errors.push("Event description must not exceed 2000 characters.");
  }
  if (notes.length > 1e3) {
    errors.push("Additional notes must not exceed 1000 characters.");
  }
  if (errors.length > 0) {
    return { valid: false, errors };
  }
  return {
    valid: true,
    errors: [],
    data: {
      eventName,
      description,
      eventDate,
      startTime,
      endTime,
      venue,
      category,
      semesterId,
      semester,
      creditHours: Math.round(creditHours * 100) / 100,
      eligibleForAttendance: input.eligibleForAttendance !== false,
      status,
      notes
    }
  };
}

// netlify/functions/lib/firebaseAdmin.ts
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
var adminApp = null;
var adminDb = null;
function formatPrivateKey(rawKey) {
  if (!rawKey) return "";
  return rawKey.replace(/^"|"$/g, "").replace(/\\n/g, "\n");
}
function getAdminApp() {
  if (adminApp) return adminApp;
  const existing = getApps();
  if (existing.length > 0) {
    adminApp = existing[0];
    return adminApp;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = formatPrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin SDK credentials are not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in server environment variables."
    );
  }
  adminApp = initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey
    })
  });
  return adminApp;
}
function getAdminAuth() {
  return getAuth(getAdminApp());
}
function getAdminDb() {
  if (adminDb) return adminDb;
  const db = getFirestore(getAdminApp());
  try {
    db.settings({ ignoreUndefinedProperties: true, preferRest: true });
  } catch {
  }
  adminDb = db;
  return adminDb;
}

// netlify/functions/lib/http.ts
var HttpError = class extends Error {
  statusCode;
  code;
  details;
  constructor(statusCode, message, code = "ERROR", details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
};
var DEFAULT_MAX_BODY_BYTES = 5 * 1024 * 1024;
var BASE_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  Vary: "Origin"
};
function jsonResponse(statusCode, body, extraHeaders) {
  return {
    statusCode,
    headers: {
      ...BASE_HEADERS,
      ...extraHeaders ?? {}
    },
    body: JSON.stringify(body)
  };
}
function excelResponse(filename, buffer) {
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    },
    body: buffer.toString("base64"),
    isBase64Encoded: true
  };
}
function parseJsonBody(event, maxBytes = DEFAULT_MAX_BODY_BYTES) {
  if (!event.body) {
    throw new HttpError(400, "Request body is required.", "EMPTY_BODY");
  }
  if (Buffer.byteLength(event.body, "utf8") > maxBytes) {
    throw new HttpError(
      413,
      "Request payload exceeds maximum allowed size.",
      "PAYLOAD_TOO_LARGE"
    );
  }
  try {
    return JSON.parse(event.body);
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.", "INVALID_JSON");
  }
}
function requireMethod(event, allowedMethods) {
  if (!allowedMethods.includes(event.httpMethod)) {
    throw new HttpError(
      405,
      `Method ${event.httpMethod} is not allowed. Expected: ${allowedMethods.join(", ")}.`,
      "METHOD_NOT_ALLOWED"
    );
  }
}
function handleError(err) {
  if (err instanceof HttpError) {
    return jsonResponse(err.statusCode, {
      error: err.message,
      code: err.code,
      ...err.details !== void 0 ? { details: err.details } : {}
    });
  }
  console.error("[NSS API Error]", err);
  const errCode = typeof err === "object" && err !== null && "code" in err ? err.code : void 0;
  const errMsg = err instanceof Error ? err.message : "";
  if (errCode === 8 || errCode === "resource-exhausted" || /RESOURCE_EXHAUSTED|Quota exceeded/i.test(errMsg)) {
    return jsonResponse(429, {
      error: "Firebase free-tier daily read/write limit has been reached for today. It resets automatically at 1:30 PM IST (midnight Pacific Time).",
      code: "FIRESTORE_QUOTA_EXCEEDED"
    });
  }
  if (errCode === 4 || errCode === 14 || errCode === "deadline-exceeded" || errCode === "unavailable" || /DEADLINE_EXCEEDED|UNAVAILABLE|ETIMEDOUT|ECONNRESET/i.test(errMsg)) {
    return jsonResponse(503, {
      error: "Database request timed out or is temporarily unavailable. Please try again in a few seconds.",
      code: "DATABASE_TEMPORARILY_UNAVAILABLE"
    });
  }
  if (errCode === 9 || errCode === "failed-precondition" || /requires an index/i.test(errMsg)) {
    return jsonResponse(503, {
      error: "A required database index is missing or still building. Please try again in a minute.",
      code: "FIRESTORE_INDEX_REQUIRED"
    });
  }
  const message = err instanceof Error && err.message.includes("Firebase Admin SDK credentials") ? err.message : "An unexpected server error occurred. Please try again later.";
  return jsonResponse(500, {
    error: message,
    code: "INTERNAL_SERVER_ERROR"
  });
}

// netlify/functions/lib/adminAccess.ts
var COLLECTION = "adminAccess";
var BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var ACCESS_CACHE_TTL_MS = 3e4;
var accessDocCache = /* @__PURE__ */ new Map();
function getEnvAdminRoleMap() {
  const roleMap = /* @__PURE__ */ new Map();
  const allowlistRaw = process.env.ADMIN_ALLOWLIST ?? "";
  allowlistRaw.split(",").map((entry) => normalizeEmail(entry)).filter(Boolean).forEach((email) => {
    roleMap.set(email, "super_admin");
  });
  const rolesRaw = process.env.ADMIN_ROLES ?? "";
  rolesRaw.split(",").map((entry) => entry.trim()).filter(Boolean).forEach((pair) => {
    const [rawEmail, rawRole] = pair.split(":");
    const email = normalizeEmail(rawEmail ?? "");
    const candidateRole = (rawRole ?? "").trim().toLowerCase();
    if (email && isValidAdminRole(candidateRole)) {
      roleMap.set(email, candidateRole);
    }
  });
  return roleMap;
}
async function resolveEffectiveAdminRole(normalizedEmail, decodedToken) {
  const db = getAdminDb();
  try {
    const cached = accessDocCache.get(normalizedEmail);
    let exists = false;
    let data = null;
    if (cached && Date.now() - cached.ts < ACCESS_CACHE_TTL_MS) {
      exists = cached.exists;
      data = cached.data;
    } else {
      const accessSnap = await db.collection(COLLECTION).doc(normalizedEmail).get();
      exists = accessSnap.exists;
      data = accessSnap.exists ? accessSnap.data() : null;
      accessDocCache.set(normalizedEmail, { exists, data, ts: Date.now() });
    }
    if (exists && data) {
      if (data.isActive === false) {
        return null;
      }
      if (isValidAdminRole(data.adminRole)) {
        return data.adminRole;
      }
    }
  } catch (err) {
    console.warn("[AdminAccess] Failed to inspect adminAccess doc:", err);
  }
  const envMap = getEnvAdminRoleMap();
  const envRole = envMap.get(normalizedEmail);
  if (envRole) {
    return envRole;
  }
  if (decodedToken) {
    const claimAdminRole = decodedToken.adminRole;
    if (isValidAdminRole(claimAdminRole)) {
      return claimAdminRole;
    }
    if (decodedToken.admin === true || decodedToken.role === "admin") {
      return "super_admin";
    }
  }
  return null;
}
var ROLE_SORT_ORDER = {
  super_admin: 0,
  editor: 1,
  nss_admin: 2,
  faculty_coordinator: 3,
  attendance_manager: 4,
  read_only_admin: 5
};
async function listAdminAccessEntries() {
  const db = getAdminDb();
  const envMap = getEnvAdminRoleMap();
  const snap = await db.collection(COLLECTION).get();
  const merged = /* @__PURE__ */ new Map();
  envMap.forEach((role, email) => {
    merged.set(email, {
      email,
      displayName: "",
      adminRole: role,
      source: "env",
      isActive: true
    });
  });
  snap.docs.forEach((doc) => {
    const data = doc.data();
    const email = normalizeEmail(data.email || doc.id);
    if (!email) return;
    if (data.isActive === false) {
      merged.delete(email);
      return;
    }
    if (isValidAdminRole(data.adminRole)) {
      merged.set(email, {
        email,
        displayName: data.displayName || "",
        adminRole: data.adminRole,
        source: "managed",
        isActive: true,
        updatedAt: data.updatedAt,
        updatedByEmail: data.updatedByEmail
      });
    }
  });
  return Array.from(merged.values()).sort((a, b) => {
    const rCmp = (ROLE_SORT_ORDER[a.adminRole] ?? 99) - (ROLE_SORT_ORDER[b.adminRole] ?? 99);
    if (rCmp !== 0) return rCmp;
    return a.email.localeCompare(b.email);
  });
}
async function syncUserAuthClaims(email, nextRole) {
  const auth = getAdminAuth();
  const db = getAdminDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  try {
    const userRecord = await auth.getUserByEmail(email);
    if (nextRole) {
      await auth.setCustomUserClaims(userRecord.uid, {
        admin: true,
        role: "admin",
        adminRole: nextRole
      });
      await db.collection("users").doc(userRecord.uid).set(
        {
          role: "admin",
          adminRole: nextRole,
          updatedAt: now
        },
        { merge: true }
      );
    } else {
      await auth.setCustomUserClaims(userRecord.uid, {
        admin: false,
        role: "student",
        adminRole: null
      });
      await auth.revokeRefreshTokens(userRecord.uid);
      await db.collection("users").doc(userRecord.uid).set(
        {
          role: "student",
          adminRole: null,
          updatedAt: now
        },
        { merge: true }
      );
    }
  } catch {
  }
}
async function upsertAdminAccess(params) {
  const email = normalizeEmail(params.email);
  if (!email || !BASIC_EMAIL_REGEX.test(email)) {
    throw new HttpError(400, "Please enter a valid email address.", "INVALID_EMAIL");
  }
  if (!isValidAdminRole(params.adminRole)) {
    throw new HttpError(400, "Selected access role is invalid.", "INVALID_ROLE");
  }
  const actorEmail = normalizeEmail(params.performedByEmail);
  if (email === actorEmail && params.adminRole !== "super_admin") {
    throw new HttpError(
      400,
      "You cannot downgrade your own Admin (Full Access) role to prevent accidental lockout.",
      "SELF_DEMOTION_BLOCKED"
    );
  }
  const currentEntries = await listAdminAccessEntries();
  const existingEntry = currentEntries.find((e) => e.email === email);
  if (existingEntry?.adminRole === "super_admin" && params.adminRole !== "super_admin") {
    const remainingSuperAdmins = currentEntries.filter(
      (e) => e.adminRole === "super_admin" && e.email !== email
    );
    if (remainingSuperAdmins.length === 0) {
      throw new HttpError(
        400,
        "At least one Admin (Full Access) account must remain active.",
        "LAST_ADMIN_PROTECTED"
      );
    }
  }
  const db = getAdminDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const docRef = db.collection(COLLECTION).doc(email);
  const existingSnap = await docRef.get();
  const prevDoc = existingSnap.exists ? existingSnap.data() : null;
  const displayName = params.displayName !== void 0 ? params.displayName.trim().slice(0, 100) : prevDoc?.displayName || "";
  const record = {
    email,
    displayName,
    adminRole: params.adminRole,
    isActive: true,
    createdAt: prevDoc?.createdAt ?? now,
    updatedAt: now,
    updatedBy: params.performedByUid,
    updatedByEmail: actorEmail
  };
  await docRef.set(record, { merge: true });
  accessDocCache.set(email, { exists: true, data: record, ts: Date.now() });
  await syncUserAuthClaims(email, params.adminRole);
  const entries = await listAdminAccessEntries();
  const entry = entries.find((e) => e.email === email) ?? {
    email,
    displayName,
    adminRole: params.adminRole,
    source: "managed",
    isActive: true,
    updatedAt: now,
    updatedByEmail: actorEmail
  };
  return { entry, entries, isNew: !existingEntry };
}
async function removeAdminAccess(params) {
  const email = normalizeEmail(params.email);
  if (!email) {
    throw new HttpError(400, "Email address is required.", "MISSING_EMAIL");
  }
  const actorEmail = normalizeEmail(params.performedByEmail);
  if (email === actorEmail) {
    throw new HttpError(
      400,
      "You cannot remove your own administrator access while signed in.",
      "SELF_REMOVAL_BLOCKED"
    );
  }
  const currentEntries = await listAdminAccessEntries();
  const target = currentEntries.find((e) => e.email === email);
  if (!target) {
    throw new HttpError(404, `No active admin or editor access found for ${email}.`, "NOT_FOUND");
  }
  if (target.adminRole === "super_admin") {
    const remainingSuperAdmins = currentEntries.filter(
      (e) => e.adminRole === "super_admin" && e.email !== email
    );
    if (remainingSuperAdmins.length === 0) {
      throw new HttpError(
        400,
        "Cannot remove the last remaining Admin (Full Access) account.",
        "LAST_ADMIN_PROTECTED"
      );
    }
  }
  const db = getAdminDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await db.collection(COLLECTION).doc(email).set(
    {
      email,
      adminRole: target.adminRole,
      isActive: false,
      updatedAt: now,
      updatedBy: params.performedByUid,
      updatedByEmail: actorEmail
    },
    { merge: true }
  );
  accessDocCache.delete(email);
  await syncUserAuthClaims(email, null);
  const entries = await listAdminAccessEntries();
  return { entries };
}

// netlify/functions/lib/audit.ts
async function recordAuditLog(params) {
  const db = getAdminDb();
  const docRef = db.collection("auditLogs").doc();
  const entry = {
    logId: docRef.id,
    action: params.action,
    performedBy: params.performedBy,
    performedByEmail: params.performedByEmail,
    eventId: params.eventId ?? null,
    semesterId: params.semesterId ?? null,
    description: params.description,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    affectedRecords: params.affectedRecords
  };
  await docRef.set(entry);
}

// netlify/functions/lib/authMiddleware.ts
var DOMAIN_RESTRICTION_MESSAGE = "Access restricted. Please sign in using your official institutional email ID.";
function extractBearerToken(event) {
  const authHeader = event.headers.authorization || event.headers.Authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    throw new HttpError(
      401,
      "Authentication required. Missing Bearer ID token.",
      "UNAUTHENTICATED"
    );
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new HttpError(401, "Authentication token is empty.", "UNAUTHENTICATED");
  }
  return token;
}
async function authenticateRequest(event, options = {}) {
  const idToken = extractBearerToken(event);
  const auth = getAdminAuth();
  const db = getAdminDb();
  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(idToken);
  } catch {
    throw new HttpError(
      401,
      "Your authentication session is invalid or has expired. Please sign in again.",
      "INVALID_TOKEN"
    );
  }
  const rawEmail = decodedToken.email;
  if (!rawEmail || decodedToken.email_verified !== true) {
    throw new HttpError(
      403,
      "Your Google account email must be verified to access this portal.",
      "EMAIL_NOT_VERIFIED"
    );
  }
  const email = normalizeEmail(rawEmail);
  const userRef = db.collection("users").doc(decodedToken.uid);
  const [adminRole, userSnap] = await Promise.all([
    resolveEffectiveAdminRole(email, decodedToken),
    userRef.get()
  ]);
  const isAdmin = adminRole !== null;
  if (!isAdmin && (decodedToken.admin === true || decodedToken.role === "admin")) {
    try {
      await auth.setCustomUserClaims(decodedToken.uid, {
        admin: false,
        role: "student",
        adminRole: null
      });
    } catch (claimErr) {
      console.warn("[Auth] Failed to revoke stale admin custom claim:", claimErr);
    }
  }
  if (!isAdmin && !isValidVitStudentEmail(email)) {
    throw new HttpError(403, DOMAIN_RESTRICTION_MESSAGE, "INVALID_EMAIL_DOMAIN");
  }
  const role = isAdmin ? "admin" : "student";
  if (isAdmin && (decodedToken.role !== "admin" || decodedToken.adminRole !== adminRole)) {
    try {
      await auth.setCustomUserClaims(decodedToken.uid, {
        admin: true,
        role: "admin",
        adminRole
      });
    } catch (claimErr) {
      console.warn("[Auth] Failed to sync admin custom claim:", claimErr);
    }
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const displayName = decodedToken.name ?? email.split("@")[0];
  const photoURL = decodedToken.picture ?? "";
  let userProfile;
  if (!userSnap.exists) {
    userProfile = {
      uid: decodedToken.uid,
      email,
      displayName,
      photoURL,
      registrationNumber: null,
      role,
      adminRole,
      isVerified: false,
      createdAt: now,
      updatedAt: now
    };
    await userRef.set(userProfile);
  } else {
    const existing = userSnap.data();
    userProfile = {
      uid: decodedToken.uid,
      email,
      displayName: existing.displayName || displayName || "",
      photoURL: photoURL || existing.photoURL || "",
      registrationNumber: existing.registrationNumber ?? null,
      programme: existing.programme || "",
      facultyId: existing.facultyId ?? null,
      facultyName: existing.facultyName || "",
      department: existing.department || "",
      academicYear: existing.academicYear || "",
      role,
      // Always server-authoritative
      adminRole,
      isVerified: Boolean(existing.isVerified && existing.registrationNumber),
      createdAt: existing.createdAt || now,
      updatedAt: existing.updatedAt || now
    };
    if (existing.role !== role || existing.adminRole !== adminRole || existing.email !== email) {
      userProfile.updatedAt = now;
      await userRef.set(
        {
          email,
          displayName: userProfile.displayName,
          photoURL: userProfile.photoURL,
          role,
          adminRole,
          updatedAt: now
        },
        { merge: true }
      );
    }
  }
  if ((options.requireAdmin || options.requiredPermission) && !isAdmin) {
    throw new HttpError(
      403,
      "Administrator privileges are required to perform this action.",
      "ADMIN_REQUIRED"
    );
  }
  if (options.requiredPermission && !hasAdminPermission(adminRole, options.requiredPermission)) {
    throw new HttpError(
      403,
      `Your administrator role (${adminRole}) does not have permission for this action.`,
      "INSUFFICIENT_ROLE_PERMISSION"
    );
  }
  if (options.requireVerifiedStudent && !isAdmin && !userProfile.isVerified) {
    throw new HttpError(
      403,
      "Please verify your Registration Number before accessing attendance records.",
      "STUDENT_NOT_VERIFIED"
    );
  }
  return {
    uid: decodedToken.uid,
    email,
    displayName: userProfile.displayName || displayName,
    photoURL,
    role,
    adminRole,
    isAdmin,
    token: decodedToken,
    userProfile
  };
}

// netlify/functions/lib/cursor.ts
function encodeCursor(values) {
  const payload = { v: values };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}
function decodeCursor(cursor) {
  if (!cursor || !cursor.trim()) return null;
  try {
    const raw = Buffer.from(cursor.trim(), "base64url").toString("utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.v) || parsed.v.length === 0) return null;
    return parsed.v;
  } catch {
    return null;
  }
}

// shared/types.ts
var DEFAULT_SEMESTER_ID = "fall_2026_27";
var DEFAULT_SEMESTER = {
  semesterId: DEFAULT_SEMESTER_ID,
  semesterName: "Fall Semester 2026\u201327",
  academicYear: "2026\u201327",
  startDate: "2026-07-01",
  endDate: "2026-12-31",
  status: "Active",
  facultyCount: 8,
  eligibleEventCount: 0,
  totalEventsCount: 0,
  createdAt: "2026-07-01T00:00:00.000Z"
};
var DEFAULT_ATTENDANCE_POLICY = {
  activeSemesterId: DEFAULT_SEMESTER_ID,
  activeSemester: DEFAULT_SEMESTER.semesterName,
  availableSemesters: [DEFAULT_SEMESTER.semesterName],
  calculationMode: "event_count",
  eligibleStatuses: ["Published", "Completed"],
  targetCreditHours: 60,
  minimumAttendancePercent: 75
};
var DEFAULT_FACULTY_COUNT = 8;
var DEFAULT_FACULTIES = Array.from(
  { length: DEFAULT_FACULTY_COUNT },
  (_, index) => {
    const slot = index + 1;
    return {
      facultyId: `faculty_${slot}`,
      semesterId: DEFAULT_SEMESTER_ID,
      slotNumber: slot,
      facultyName: `Faculty ${slot}`,
      unitName: `NSS Unit ${slot}`,
      email: "",
      department: "",
      studentCount: 0,
      isActive: true,
      createdAt: "2026-07-01T00:00:00.000Z"
    };
  }
);

// netlify/functions/lib/policy.ts
var POLICY_DOC_PATH = "settings/attendancePolicy";
var POLICY_CACHE_TTL_MS = 3e4;
var cachedPolicy = null;
async function getAttendancePolicy() {
  if (cachedPolicy && Date.now() - cachedPolicy.ts < POLICY_CACHE_TTL_MS) {
    return cachedPolicy.value;
  }
  const db = getAdminDb();
  const snap = await db.doc(POLICY_DOC_PATH).get();
  if (!snap.exists) {
    const fallback = { ...DEFAULT_ATTENDANCE_POLICY };
    cachedPolicy = { value: fallback, ts: Date.now() };
    return fallback;
  }
  const data = snap.data();
  const resolved = {
    activeSemesterId: data.activeSemesterId || DEFAULT_SEMESTER_ID,
    activeSemester: data.activeSemester || DEFAULT_ATTENDANCE_POLICY.activeSemester,
    availableSemesters: Array.isArray(data.availableSemesters) && data.availableSemesters.length > 0 ? data.availableSemesters : DEFAULT_ATTENDANCE_POLICY.availableSemesters,
    calculationMode: data.calculationMode === "credit_hours" ? "credit_hours" : "event_count",
    eligibleStatuses: Array.isArray(data.eligibleStatuses) && data.eligibleStatuses.length > 0 ? data.eligibleStatuses : DEFAULT_ATTENDANCE_POLICY.eligibleStatuses,
    targetCreditHours: typeof data.targetCreditHours === "number" && data.targetCreditHours > 0 ? data.targetCreditHours : DEFAULT_ATTENDANCE_POLICY.targetCreditHours,
    minimumAttendancePercent: typeof data.minimumAttendancePercent === "number" && data.minimumAttendancePercent >= 0 && data.minimumAttendancePercent <= 100 ? data.minimumAttendancePercent : DEFAULT_ATTENDANCE_POLICY.minimumAttendancePercent,
    updatedAt: data.updatedAt,
    updatedBy: data.updatedBy
  };
  cachedPolicy = { value: resolved, ts: Date.now() };
  return resolved;
}
async function saveAttendancePolicy(policy, adminUid) {
  const db = getAdminDb();
  const activeSemesterId = policy.activeSemesterId?.trim().toLowerCase() || DEFAULT_SEMESTER_ID;
  const activeSemester = policy.activeSemester.trim() || DEFAULT_ATTENDANCE_POLICY.activeSemester;
  const sanitized = {
    activeSemesterId,
    activeSemester,
    availableSemesters: Array.from(
      /* @__PURE__ */ new Set([
        activeSemester,
        ...(policy.availableSemesters ?? []).map((s) => s.trim()).filter(Boolean)
      ])
    ),
    calculationMode: policy.calculationMode === "credit_hours" ? "credit_hours" : "event_count",
    eligibleStatuses: policy.eligibleStatuses.length > 0 ? policy.eligibleStatuses : DEFAULT_ATTENDANCE_POLICY.eligibleStatuses,
    targetCreditHours: Number.isFinite(policy.targetCreditHours) && policy.targetCreditHours > 0 ? Math.round(policy.targetCreditHours * 100) / 100 : DEFAULT_ATTENDANCE_POLICY.targetCreditHours,
    minimumAttendancePercent: Number.isFinite(policy.minimumAttendancePercent) && policy.minimumAttendancePercent >= 0 && policy.minimumAttendancePercent <= 100 ? Math.round(policy.minimumAttendancePercent) : DEFAULT_ATTENDANCE_POLICY.minimumAttendancePercent,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedBy: adminUid
  };
  await db.doc(POLICY_DOC_PATH).set(sanitized, { merge: true });
  cachedPolicy = { value: sanitized, ts: Date.now() };
  return sanitized;
}

// netlify/functions/lib/semesters.ts
var SEMESTERS_CACHE_TTL_MS = 3e4;
var cachedSemesters = null;
function invalidateSemestersCache() {
  cachedSemesters = null;
}
async function listSemesters() {
  if (cachedSemesters && Date.now() - cachedSemesters.ts < SEMESTERS_CACHE_TTL_MS) {
    return cachedSemesters.list;
  }
  const db = getAdminDb();
  const colRef = db.collection("semesters");
  const snap = await colRef.get();
  if (snap.empty) {
    const seeded = {
      ...DEFAULT_SEMESTER,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await colRef.doc(seeded.semesterId).set(seeded);
    cachedSemesters = { list: [seeded], ts: Date.now() };
    return [seeded];
  }
  const semesters = snap.docs.map((doc) => ({
    ...doc.data(),
    semesterId: doc.id
  }));
  semesters.sort((a, b) => {
    if (a.status === "Active" && b.status !== "Active") return -1;
    if (b.status === "Active" && a.status !== "Active") return 1;
    return (b.startDate || "").localeCompare(a.startDate || "");
  });
  cachedSemesters = { list: semesters, ts: Date.now() };
  return semesters;
}
async function getSemesterById(semesterId) {
  const cleanId = semesterId.trim().toLowerCase() || DEFAULT_SEMESTER_ID;
  if (cachedSemesters && Date.now() - cachedSemesters.ts < SEMESTERS_CACHE_TTL_MS) {
    const hit = cachedSemesters.list.find((s) => s.semesterId === cleanId);
    if (hit) return hit;
  }
  const db = getAdminDb();
  const snap = await db.collection("semesters").doc(cleanId).get();
  if (snap.exists) {
    return { ...snap.data(), semesterId: snap.id };
  }
  if (cleanId === DEFAULT_SEMESTER_ID) {
    const seeded = {
      ...DEFAULT_SEMESTER,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await db.collection("semesters").doc(cleanId).set(seeded);
    return seeded;
  }
  return null;
}
async function refreshSemesterEventCounts(semesterId, policy) {
  const db = getAdminDb();
  const eventsSnap = await db.collection("events").where("semesterId", "==", semesterId).select("status", "eligibleForAttendance", "creditHours").get();
  const eligibleStatuses = new Set(
    policy.eligibleStatuses.length > 0 ? policy.eligibleStatuses : ["Published", "Completed"]
  );
  const totalEventsCount = eventsSnap.size;
  let eligibleEventCount = 0;
  let totalCreditHoursConducted = 0;
  eventsSnap.docs.forEach((doc) => {
    const status = doc.get("status");
    const eligibleFlag = doc.get("eligibleForAttendance");
    if (eligibleStatuses.has(status) && eligibleFlag !== false) {
      eligibleEventCount += 1;
      totalCreditHoursConducted += Number(doc.get("creditHours")) || 0;
    }
  });
  totalCreditHoursConducted = Math.round(totalCreditHoursConducted * 100) / 100;
  await db.collection("semesters").doc(semesterId).set(
    {
      totalEventsCount,
      eligibleEventCount,
      totalCreditHoursConducted,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    },
    { merge: true }
  );
  invalidateSemestersCache();
  return { eligibleEventCount, totalEventsCount, totalCreditHoursConducted };
}
async function upsertSemester(params) {
  const db = getAdminDb();
  const docRef = db.collection("semesters").doc(params.semesterId);
  const existing = await docRef.get();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existingData = existing.exists ? existing.data() : null;
  const resolvedFacultyCount = params.facultyCount && Number.isInteger(params.facultyCount) && params.facultyCount >= 1 ? params.facultyCount : existingData?.facultyCount ?? 8;
  const record = {
    semesterId: params.semesterId,
    semesterName: params.semesterName.trim(),
    academicYear: params.academicYear.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
    status: params.status,
    facultyCount: resolvedFacultyCount,
    eligibleEventCount: existingData?.eligibleEventCount ?? 0,
    totalEventsCount: existingData?.totalEventsCount ?? 0,
    createdAt: existingData?.createdAt ?? now,
    updatedAt: now,
    createdBy: existingData?.createdBy ?? params.adminUid
  };
  await docRef.set(record, { merge: true });
  invalidateSemestersCache();
  return record;
}

// shared/attendancePolicy.ts
function computePercentageFromCounters(params) {
  const policy = params.policy ?? DEFAULT_ATTENDANCE_POLICY;
  const totalHours = Math.round((Number(params.totalCreditHours) || 0) * 100) / 100;
  const attended = Math.max(0, Number(params.eventsAttended) || 0);
  const eligible = Math.max(0, Number(params.eligibleEventCount) || 0);
  if (policy.calculationMode === "credit_hours") {
    const target = policy.targetCreditHours > 0 ? policy.targetCreditHours : 60;
    const rawPct2 = totalHours / target * 100;
    const attendancePercentage2 = Math.min(100, Math.round(rawPct2 * 10) / 10);
    return {
      attendancePercentage: attendancePercentage2,
      numerator: totalHours,
      denominator: target,
      policyExplanation: `${totalHours} of ${target} target EXC credit hours earned.`
    };
  }
  if (eligible === 0) {
    return {
      attendancePercentage: 0,
      numerator: 0,
      denominator: 0,
      policyExplanation: "No published eligible NSS events have been recorded yet for this semester."
    };
  }
  const numerator = Math.min(attended, eligible);
  const rawPct = numerator / eligible * 100;
  const attendancePercentage = Math.round(rawPct * 10) / 10;
  return {
    attendancePercentage,
    numerator,
    denominator: eligible,
    policyExplanation: `${numerator} of ${eligible} published eligible events attended.`
  };
}

// netlify/functions/lib/summaries.ts
var SAFE_BATCH_WRITE_LIMIT = 400;
function isStudentInSemesterRoster(entry, semesterId) {
  if (!entry || entry.isActive === false) return false;
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  if (cleanSem === DEFAULT_SEMESTER_ID) {
    return !entry.semesterId || entry.semesterId === DEFAULT_SEMESTER_ID || Boolean(entry.semesterFaculties?.[DEFAULT_SEMESTER_ID]) || Array.isArray(entry.semesterIds) && entry.semesterIds.includes(DEFAULT_SEMESTER_ID);
  }
  return entry.semesterId === cleanSem || Boolean(entry.semesterFaculties?.[cleanSem]) || Array.isArray(entry.semesterIds) && entry.semesterIds.includes(cleanSem);
}
function formatHourBucketLabel(hours) {
  const rounded = Math.round(hours * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded} hrs`;
}
async function getOrMaterializeStudentSummary(params) {
  const db = getAdminDb();
  const regNo = normalizeRegistrationNumber(params.registrationNumber);
  const semesterId = params.semesterId.trim().toLowerCase();
  const summaryId = buildStudentSummaryDocId(semesterId, regNo);
  const [summarySnap, semesterDoc] = await Promise.all([
    db.collection("studentSummaries").doc(summaryId).get(),
    getSemesterById(semesterId)
  ]);
  const semesterName = semesterDoc?.semesterName ?? params.policy.activeSemester;
  const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
  if (summarySnap.exists) {
    const existing = summarySnap.data();
    const recomputed = computePercentageFromCounters({
      eventsAttended: existing.eventsAttended,
      eligibleEventCount,
      totalCreditHours: existing.totalCreditHours,
      policy: params.policy
    });
    const nextFacultyId = params.facultyId ?? existing.facultyId ?? "";
    const nextFacultyName = params.facultyName ?? existing.facultyName ?? "";
    const nextStudentName = params.studentName ?? existing.studentName ?? "";
    if (existing.eligibleEventCount !== eligibleEventCount || existing.attendancePercentage !== recomputed.attendancePercentage || params.facultyId !== void 0 && existing.facultyId !== nextFacultyId || params.facultyName !== void 0 && existing.facultyName !== nextFacultyName) {
      const refreshed = {
        ...existing,
        studentName: nextStudentName,
        facultyId: nextFacultyId,
        facultyName: nextFacultyName,
        eligibleEventCount,
        attendancePercentage: recomputed.attendancePercentage,
        lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
      };
      await db.collection("studentSummaries").doc(summaryId).set(refreshed, { merge: true });
      return refreshed;
    }
    return existing;
  }
  const attendanceSnap = await db.collection("attendance").where("registrationNumber", "==", regNo).where("semesterId", "==", semesterId).get();
  let eventsAttended = 0;
  let totalCreditHours = 0;
  attendanceSnap.docs.forEach((doc) => {
    const rec = doc.data();
    if (rec.attendanceStatus === "Present") {
      eventsAttended += 1;
      totalCreditHours += Number(rec.creditHoursSnapshot) || 0;
    }
  });
  totalCreditHours = Math.round(totalCreditHours * 100) / 100;
  const computed = computePercentageFromCounters({
    eventsAttended,
    eligibleEventCount,
    totalCreditHours,
    policy: params.policy
  });
  const summary = {
    summaryId,
    registrationNumber: regNo,
    studentName: params.studentName || "",
    email: params.email,
    facultyId: params.facultyId || "",
    facultyName: params.facultyName || "",
    semesterId,
    semesterName,
    isActive: true,
    isVerified: params.isVerified ?? true,
    linkedUid: params.linkedUid ?? null,
    eventsAttended,
    totalCreditHours,
    eligibleEventCount,
    attendancePercentage: computed.attendancePercentage,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  };
  await db.collection("studentSummaries").doc(summaryId).set(summary, { merge: true });
  return summary;
}
async function recalculateSemesterSummaries(semesterId, policy) {
  const db = getAdminDb();
  const { eligibleEventCount } = await refreshSemesterEventCounts(semesterId, policy);
  const summariesSnap = await db.collection("studentSummaries").where("semesterId", "==", semesterId).get();
  if (summariesSnap.empty) {
    return { eligibleEventCount, updatedSummaries: 0 };
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const docsToUpdate = summariesSnap.docs.filter((doc) => {
    const data = doc.data();
    const next = computePercentageFromCounters({
      eventsAttended: data.eventsAttended,
      eligibleEventCount,
      totalCreditHours: data.totalCreditHours,
      policy
    });
    return data.eligibleEventCount !== eligibleEventCount || data.attendancePercentage !== next.attendancePercentage;
  });
  const chunks = chunkArray(docsToUpdate, SAFE_BATCH_WRITE_LIMIT);
  for (const chunk of chunks) {
    const batch = db.batch();
    for (const doc of chunk) {
      const data = doc.data();
      const next = computePercentageFromCounters({
        eventsAttended: data.eventsAttended,
        eligibleEventCount,
        totalCreditHours: data.totalCreditHours,
        policy
      });
      batch.update(doc.ref, {
        eligibleEventCount,
        attendancePercentage: next.attendancePercentage,
        lastUpdated: now
      });
    }
    await batch.commit();
  }
  return { eligibleEventCount, updatedSummaries: docsToUpdate.length };
}
async function ensureSummaryDocsForRosterBatch(params) {
  const db = getAdminDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const chunk of chunkArray(params.entries, 300)) {
    const refs = chunk.map(
      (item) => db.collection("studentSummaries").doc(buildStudentSummaryDocId(params.semesterId, item.registrationNumber))
    );
    const existingSnaps = await db.getAll(...refs);
    const batch = db.batch();
    existingSnaps.forEach((snap, idx) => {
      const item = chunk[idx];
      const summaryId = buildStudentSummaryDocId(params.semesterId, item.registrationNumber);
      if (snap.exists) {
        batch.update(refs[idx], {
          ...item.email ? { email: item.email } : {},
          ...item.studentName ? { studentName: item.studentName } : {},
          ...item.programme ? { programme: item.programme } : {},
          ...item.facultyId !== void 0 ? { facultyId: item.facultyId } : {},
          ...item.facultyName !== void 0 ? { facultyName: item.facultyName } : {},
          ...item.department ? { department: item.department } : {},
          ...item.academicYear ? { academicYear: item.academicYear } : {},
          enrolledInRoster: true,
          isActive: true,
          isVerified: item.isVerified,
          linkedUid: item.linkedUid,
          lastUpdated: now
        });
      } else {
        const docData = {
          summaryId,
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || "",
          programme: item.programme || "",
          email: item.email,
          facultyId: item.facultyId || "",
          facultyName: item.facultyName || "",
          department: item.department || "",
          academicYear: item.academicYear || "",
          semesterId: params.semesterId,
          semesterName: params.semesterName,
          enrolledInRoster: true,
          isActive: true,
          isVerified: item.isVerified,
          linkedUid: item.linkedUid,
          eventsAttended: 0,
          totalCreditHours: 0,
          eligibleEventCount: params.eligibleEventCount,
          attendancePercentage: 0,
          lastUpdated: now
        };
        batch.set(refs[idx], docData);
      }
    });
    await batch.commit();
  }
}
async function syncVerificationToStudentSummaries(params) {
  const db = getAdminDb();
  const regNo = normalizeRegistrationNumber(params.registrationNumber);
  const snap = await db.collection("studentSummaries").where("registrationNumber", "==", regNo).get();
  if (snap.empty) return;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  for (const chunk of chunkArray(snap.docs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.update(doc.ref, {
        isVerified: params.isVerified,
        linkedUid: params.linkedUid,
        ...params.email ? { email: params.email } : {},
        lastUpdated: now
      });
    });
    await batch.commit();
  }
}
async function fetchSemesterRegisteredStudents(semesterId) {
  const db = getAdminDb();
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim();
  if (cleanSem.toUpperCase() === "ALL") {
    const rosterSnap = await db.collection("studentRoster").select("isActive", "linkedUid").get();
    const registeredRegNos2 = /* @__PURE__ */ new Set();
    let verifiedStudentsCount = 0;
    rosterSnap.docs.forEach((doc) => {
      if (doc.get("isActive") === false) return;
      registeredRegNos2.add(normalizeRegistrationNumber(doc.id));
      if (doc.get("linkedUid")) verifiedStudentsCount += 1;
    });
    return { registeredRegNos: registeredRegNos2, verifiedStudentsCount };
  }
  const lowerSem = cleanSem.toLowerCase();
  if (lowerSem === DEFAULT_SEMESTER_ID) {
    const rosterSnap = await db.collection("studentRoster").select("isActive", "linkedUid", "semesterId", "semesterIds", "semesterFaculties").get();
    const registeredRegNos2 = /* @__PURE__ */ new Set();
    let verifiedStudentsCount = 0;
    rosterSnap.docs.forEach((doc) => {
      const entry = doc.data();
      if (!isStudentInSemesterRoster(entry, DEFAULT_SEMESTER_ID)) return;
      registeredRegNos2.add(normalizeRegistrationNumber(doc.id));
      if (entry.linkedUid) verifiedStudentsCount += 1;
    });
    return { registeredRegNos: registeredRegNos2, verifiedStudentsCount };
  }
  const [byArraySnap, byDirectSnap] = await Promise.all([
    db.collection("studentRoster").where("semesterIds", "array-contains", lowerSem).select("isActive", "linkedUid", "semesterId", "semesterIds", "semesterFaculties").get(),
    db.collection("studentRoster").where("semesterId", "==", lowerSem).select("isActive", "linkedUid", "semesterId", "semesterIds", "semesterFaculties").get()
  ]);
  const registeredRegNos = /* @__PURE__ */ new Set();
  const verifiedRegNos = /* @__PURE__ */ new Set();
  for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
    const entry = doc.data();
    if (!isStudentInSemesterRoster(entry, lowerSem)) continue;
    const regNo = normalizeRegistrationNumber(doc.id);
    registeredRegNos.add(regNo);
    if (entry.linkedUid) verifiedRegNos.add(regNo);
  }
  return { registeredRegNos, verifiedStudentsCount: verifiedRegNos.size };
}
async function reconcileSemesterExcAttendance(semesterId, policyOverride) {
  const db = getAdminDb();
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const [policy, rosterScope, eventsSnap, semAttSnap, summariesSnap, semesterDoc] = await Promise.all([
    policyOverride ? Promise.resolve(policyOverride) : getAttendancePolicy(),
    fetchSemesterRegisteredStudents(cleanSem),
    db.collection("events").where("semesterId", "==", cleanSem).get(),
    db.collection("attendance").where("semesterId", "==", cleanSem).get(),
    db.collection("studentSummaries").where("semesterId", "==", cleanSem).get(),
    getSemesterById(cleanSem)
  ]);
  const { registeredRegNos } = rosterScope;
  if (cleanSem === DEFAULT_SEMESTER_ID && registeredRegNos.size === 0) {
    return {
      semesterId: cleanSem,
      registeredCount: 0,
      removedStrayAttendance: 0,
      removedStraySummaries: 0,
      updatedEvents: 0,
      updatedSummaries: 0
    };
  }
  const eventIds = eventsSnap.docs.map((d) => d.id);
  const attDocsById = /* @__PURE__ */ new Map();
  semAttSnap.docs.forEach((doc) => attDocsById.set(doc.id, doc));
  for (const evtChunk of chunkArray(eventIds, 30)) {
    const byEvtSnap = await db.collection("attendance").where("eventId", "in", evtChunk).get();
    byEvtSnap.docs.forEach((doc) => attDocsById.set(doc.id, doc));
  }
  const strayAttDocs = [];
  const validEventStats = /* @__PURE__ */ new Map();
  const validStudentStats = /* @__PURE__ */ new Map();
  attDocsById.forEach((doc) => {
    const rec = doc.data();
    const regNo = normalizeRegistrationNumber(rec.registrationNumber || "");
    if (!regNo || !registeredRegNos.has(regNo)) {
      strayAttDocs.push(doc);
      return;
    }
    if (rec.attendanceStatus === "Present") {
      const hrs = Number(rec.creditHoursSnapshot) || 0;
      if (rec.eventId) {
        const evtStat = validEventStats.get(rec.eventId) ?? { count: 0, hours: 0 };
        evtStat.count += 1;
        evtStat.hours += hrs;
        validEventStats.set(rec.eventId, evtStat);
      }
      const stuStat = validStudentStats.get(regNo) ?? {
        eventsAttended: 0,
        totalCreditHours: 0
      };
      stuStat.eventsAttended += 1;
      stuStat.totalCreditHours += hrs;
      validStudentStats.set(regNo, stuStat);
    }
  });
  for (const chunk of chunkArray(strayAttDocs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const eventsToUpdate = [];
  eventsSnap.docs.forEach((doc) => {
    const evt = doc.data();
    const stat = validEventStats.get(doc.id) ?? { count: 0, hours: 0 };
    const expectedCount = stat.count;
    const expectedHours = Math.round(stat.hours * 100) / 100;
    const currentCount = Number(evt.attendanceCount ?? 0);
    const currentHours = Math.round(Number(evt.totalHoursDistributed ?? 0) * 100) / 100;
    if (currentCount !== expectedCount || currentHours !== expectedHours) {
      eventsToUpdate.push({
        ref: doc.ref,
        count: expectedCount,
        hours: expectedHours
      });
    }
  });
  for (const chunk of chunkArray(eventsToUpdate, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((item) => {
      batch.set(
        item.ref,
        {
          attendanceCount: item.count,
          totalHoursDistributed: item.hours,
          updatedAt: now
        },
        { merge: true }
      );
    });
    await batch.commit();
  }
  const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
  const straySummaryDocs = [];
  const summariesToUpdate = [];
  summariesSnap.docs.forEach((doc) => {
    const s = doc.data();
    const regNo = normalizeRegistrationNumber(s.registrationNumber || "");
    if (!regNo || !registeredRegNos.has(regNo)) {
      straySummaryDocs.push(doc);
      return;
    }
    const stuStat = validStudentStats.get(regNo) ?? {
      eventsAttended: 0,
      totalCreditHours: 0
    };
    const expectedAttended = stuStat.eventsAttended;
    const expectedHours = Math.round(stuStat.totalCreditHours * 100) / 100;
    const computed = computePercentageFromCounters({
      eventsAttended: expectedAttended,
      eligibleEventCount,
      totalCreditHours: expectedHours,
      policy
    });
    if ((s.eventsAttended ?? 0) !== expectedAttended || Math.round((s.totalCreditHours ?? 0) * 100) / 100 !== expectedHours || (s.eligibleEventCount ?? 0) !== eligibleEventCount || (s.attendancePercentage ?? 0) !== computed.attendancePercentage || s.enrolledInRoster !== true) {
      summariesToUpdate.push({
        ref: doc.ref,
        eventsAttended: expectedAttended,
        totalCreditHours: expectedHours,
        eligibleEventCount,
        attendancePercentage: computed.attendancePercentage
      });
    }
  });
  for (const chunk of chunkArray(straySummaryDocs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
  for (const chunk of chunkArray(summariesToUpdate, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((item) => {
      batch.set(
        item.ref,
        {
          enrolledInRoster: true,
          eventsAttended: item.eventsAttended,
          totalCreditHours: item.totalCreditHours,
          eligibleEventCount: item.eligibleEventCount,
          attendancePercentage: item.attendancePercentage,
          lastUpdated: now
        },
        { merge: true }
      );
    });
    await batch.commit();
  }
  if (strayAttDocs.length > 0 || straySummaryDocs.length > 0 || eventsToUpdate.length > 0 || summariesToUpdate.length > 0) {
    await invalidateDashboardCache(cleanSem);
  }
  return {
    semesterId: cleanSem,
    registeredCount: registeredRegNos.size,
    removedStrayAttendance: strayAttDocs.length,
    removedStraySummaries: straySummaryDocs.length,
    updatedEvents: eventsToUpdate.length,
    updatedSummaries: summariesToUpdate.length
  };
}
async function computeAdminDashboardData(params) {
  const db = getAdminDb();
  const { semesterId, policy, dateFrom, dateTo } = params;
  const isFilteredByDate = Boolean(dateFrom || dateTo);
  const DASHBOARD_CACHE_VERSION = 5;
  if (!isFilteredByDate && !params.forceRefresh) {
    const cacheSnap = await db.collection("dashboardStats").doc(semesterId).get();
    if (cacheSnap.exists) {
      const cached = cacheSnap.data();
      const ageMs = Date.now() - new Date(cached.cachedAt || 0).getTime();
      if (cached.cacheVersion === DASHBOARD_CACHE_VERSION && Number.isFinite(ageMs) && ageMs < 24 * 60 * 60 * 1e3) {
        return cached;
      }
    }
  }
  const targetSummarySemesterId = semesterId === "ALL" ? policy.activeSemesterId : semesterId;
  const [semesters, rosterScope, eventsSnap, uploadsSnap, summariesSnap] = await Promise.all([
    listSemesters(),
    fetchSemesterRegisteredStudents(semesterId),
    semesterId === "ALL" ? db.collection("events").get() : db.collection("events").where("semesterId", "==", semesterId).get(),
    semesterId === "ALL" ? db.collection("attendanceUploads").orderBy("timestamp", "desc").limit(10).get() : db.collection("attendanceUploads").where("semesterId", "==", semesterId).orderBy("timestamp", "desc").limit(10).get(),
    db.collection("studentSummaries").where("semesterId", "==", targetSummarySemesterId).select("registrationNumber", "totalCreditHours", "eventsAttended").get()
  ]);
  const { registeredRegNos, verifiedStudentsCount } = rosterScope;
  const totalRegisteredStudents = registeredRegNos.size;
  let events = eventsSnap.docs.map((doc) => ({
    ...doc.data(),
    eventId: doc.id,
    attendanceCount: Number(doc.get("attendanceCount") ?? 0),
    totalHoursDistributed: Number(doc.get("totalHoursDistributed") ?? 0)
  }));
  if (dateFrom) {
    events = events.filter((e) => e.eventDate >= dateFrom);
  }
  if (dateTo) {
    events = events.filter((e) => e.eventDate <= dateTo);
  }
  const eligibleStatuses = new Set(policy.eligibleStatuses);
  const eligibleEvents = events.filter(
    (e) => eligibleStatuses.has(e.status) && e.eligibleForAttendance !== false
  );
  const totalCreditHoursDistributed = Math.round(
    eligibleEvents.reduce((s, e) => s + (Number(e.creditHours) || 0), 0) * 100
  ) / 100;
  const hoursByStudent = /* @__PURE__ */ new Map();
  let excAttendanceRecordsCount = 0;
  summariesSnap.docs.forEach((doc) => {
    const regNo = normalizeRegistrationNumber(
      doc.get("registrationNumber") || ""
    );
    if (!regNo || !registeredRegNos.has(regNo)) return;
    const hrs = Math.round((Number(doc.get("totalCreditHours")) || 0) * 100) / 100;
    const attended = Number(doc.get("eventsAttended")) || 0;
    hoursByStudent.set(regNo, hrs);
    excAttendanceRecordsCount += attended;
  });
  const eventParticipation = events.map((evt) => {
    const attendees = semesterId !== "ALL" && totalRegisteredStudents === 0 ? 0 : evt.attendanceCount || 0;
    return {
      eventId: evt.eventId,
      eventName: evt.eventName,
      eventDate: evt.eventDate,
      creditHours: evt.creditHours,
      attendees,
      totalHoursDistributed: evt.creditHours,
      status: evt.status,
      semesterId: evt.semesterId,
      semester: evt.semester
    };
  }).sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  const totalAttendanceEntries = semesterId === "ALL" || isFilteredByDate ? eventParticipation.reduce((s, e) => s + e.attendees, 0) : excAttendanceRecordsCount;
  const recentEvents = [...events].map((evt) => ({
    ...evt,
    attendanceCount: semesterId !== "ALL" && totalRegisteredStudents === 0 ? 0 : evt.attendanceCount || 0
  })).sort((a, b) => b.eventDate.localeCompare(a.eventDate)).slice(0, 8);
  const recentUploads = uploadsSnap.docs.map((doc) => ({
    ...doc.data(),
    uploadId: doc.id
  }));
  const exactHourCounts = /* @__PURE__ */ new Map();
  registeredRegNos.forEach((regNo) => {
    const hrs = hoursByStudent.get(regNo) ?? 0;
    exactHourCounts.set(hrs, (exactHourCounts.get(hrs) ?? 0) + 1);
  });
  const attendanceDistribution = totalRegisteredStudents === 0 ? [] : Array.from(exactHourCounts.entries()).sort((a, b) => a[0] - b[0]).map(([hrs, count]) => ({
    bucket: formatHourBucketLabel(hrs),
    count
  }));
  const matchedSemester = semesters.find((s) => s.semesterId === semesterId);
  const semesterName = semesterId === "ALL" ? "All Semesters" : matchedSemester?.semesterName ?? policy.activeSemester;
  const dashboard = {
    semesterId,
    semesterName,
    stats: {
      totalRegisteredStudents,
      verifiedStudentsCount,
      totalEventsConducted: eligibleEvents.length,
      totalEventsAll: events.length,
      totalAttendanceEntries,
      totalCreditHoursDistributed
    },
    policy,
    semesters,
    recentEvents,
    recentUploads,
    eventParticipation,
    attendanceDistribution,
    cachedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  if (!isFilteredByDate) {
    await db.collection("dashboardStats").doc(semesterId).set({ ...dashboard, cacheVersion: DASHBOARD_CACHE_VERSION });
  }
  return dashboard;
}
async function invalidateDashboardCache(semesterId) {
  const db = getAdminDb();
  const keys = Array.from(/* @__PURE__ */ new Set(["ALL", ...semesterId ? [semesterId] : []]));
  await Promise.all(
    keys.map(
      (key) => db.collection("dashboardStats").doc(key).delete().catch(() => void 0)
    )
  );
}
async function fetchDocsInChunks(collectionName, docIds) {
  const db = getAdminDb();
  const result = /* @__PURE__ */ new Map();
  if (docIds.length === 0) return result;
  for (const chunk of chunkArray(docIds, 300)) {
    const refs = chunk.map((id) => db.collection(collectionName).doc(id));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap) => {
      if (snap.exists) {
        result.set(snap.id, snap.data());
      }
    });
  }
  return result;
}

// netlify/functions/admin-settings.ts
var handler = async (event) => {
  try {
    requireMethod(event, ["GET", "POST"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === "POST" ? "manage_settings" : "view_audit_logs"
    });
    const db = getAdminDb();
    if (event.httpMethod === "GET") {
      const pageSize = Math.min(
        50,
        Math.max(10, Number(event.queryStringParameters?.pageSize ?? "25") || 25)
      );
      const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
      let logsQuery = db.collection("auditLogs").orderBy("timestamp", "desc");
      if (cursorValues && cursorValues.length === 1) {
        logsQuery = logsQuery.startAfter(cursorValues[0]);
      }
      const [policy, semesters2, logsSnap, logsCountSnap, adminAccess] = await Promise.all([
        getAttendancePolicy(),
        listSemesters(),
        logsQuery.limit(pageSize + 1).get(),
        db.collection("auditLogs").count().get(),
        listAdminAccessEntries()
      ]);
      const hasMoreLogs = logsSnap.docs.length > pageSize;
      const pageDocs = hasMoreLogs ? logsSnap.docs.slice(0, pageSize) : logsSnap.docs;
      const auditLogs = pageDocs.map((doc) => ({
        ...doc.data(),
        logId: doc.id
      }));
      const lastLog = auditLogs[auditLogs.length - 1];
      const nextLogsCursor = hasMoreLogs && lastLog ? encodeCursor([lastLog.timestamp]) : null;
      return jsonResponse(200, {
        policy,
        semesters: semesters2,
        adminAccess,
        auditLogs,
        totalAuditLogs: logsCountSnap.data().count,
        nextLogsCursor,
        hasMoreLogs,
        securityInfo: {
          adminEmail: authCtx.email,
          allowlistCount: adminAccess.length,
          authMode: "Firebase ID Token + Server Access Control List"
        }
      });
    }
    const body = parseJsonBody(event);
    if (body.action === "save_access") {
      const email = String(body.email ?? "").trim();
      const displayName = body.displayName !== void 0 ? String(body.displayName) : void 0;
      const adminRole = body.adminRole;
      const { entry, entries, isNew } = await upsertAdminAccess({
        email,
        displayName,
        adminRole,
        performedByUid: authCtx.uid,
        performedByEmail: authCtx.email
      });
      const roleLabel = ADMIN_ROLE_LABELS[entry.adminRole] ?? entry.adminRole;
      await recordAuditLog({
        action: isNew ? "ADMIN_ACCESS_ADDED" : "ADMIN_ACCESS_UPDATED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: isNew ? `Granted ${roleLabel} access to ${entry.email}.` : `Updated access for ${entry.email} to ${roleLabel}.`,
        affectedRecords: 1
      });
      return jsonResponse(200, {
        entry,
        adminAccess: entries,
        message: isNew ? `Granted ${roleLabel} access to ${entry.email}.` : `Updated ${entry.email} to ${roleLabel}.`
      });
    }
    if (body.action === "remove_access") {
      const email = String(body.email ?? "").trim();
      const { entries } = await removeAdminAccess({
        email,
        performedByUid: authCtx.uid,
        performedByEmail: authCtx.email
      });
      await recordAuditLog({
        action: "ADMIN_ACCESS_REMOVED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: `Revoked administrator/editor access for ${email.toLowerCase()}.`,
        affectedRecords: 1
      });
      return jsonResponse(200, {
        adminAccess: entries,
        message: `Removed admin/editor access for ${email.toLowerCase()}.`
      });
    }
    if (body.action === "clear_student_logins") {
      const auth = getAdminAuth();
      const [activeAdmins, envAdminMap] = await Promise.all([
        listAdminAccessEntries(),
        Promise.resolve(getEnvAdminRoleMap())
      ]);
      const protectedAdminEmails = /* @__PURE__ */ new Set([
        normalizeEmail(authCtx.email),
        ...activeAdmins.map((a) => normalizeEmail(a.email)),
        ...Array.from(envAdminMap.keys())
      ]);
      const uidsToDelete = [];
      let nextPageToken;
      do {
        const listRes = await auth.listUsers(1e3, nextPageToken);
        for (const u of listRes.users) {
          const email = normalizeEmail(u.email ?? "");
          const isClaimAdmin = u.customClaims?.admin === true || u.customClaims?.role === "admin";
          if (u.uid === authCtx.uid || protectedAdminEmails.has(email) || isClaimAdmin) {
            continue;
          }
          uidsToDelete.push(u.uid);
        }
        nextPageToken = listRes.pageToken;
      } while (nextPageToken);
      let deletedAuthUsers = 0;
      for (const uidChunk of chunkArray(uidsToDelete, 500)) {
        const delRes = await auth.deleteUsers(uidChunk);
        deletedAuthUsers += delRes.successCount;
      }
      const usersSnap = await db.collection("users").get();
      const userDocsToDelete = usersSnap.docs.filter((doc) => {
        const email = normalizeEmail(doc.get("email") ?? "");
        const role = doc.get("role") ?? "student";
        return doc.id !== authCtx.uid && role !== "admin" && !protectedAdminEmails.has(email);
      });
      for (const chunk of chunkArray(userDocsToDelete, 400)) {
        const batch = db.batch();
        chunk.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const rosterSnap = await db.collection("studentRoster").get();
      const rosterToClear = rosterSnap.docs.filter(
        (doc) => Boolean(doc.get("linkedUid")) || Boolean(doc.get("email"))
      );
      for (const chunk of chunkArray(rosterToClear, 400)) {
        const batch = db.batch();
        chunk.forEach((doc) => {
          batch.set(
            doc.ref,
            { linkedUid: null, email: "", updatedAt: now },
            { merge: true }
          );
        });
        await batch.commit();
      }
      const summariesSnap = await db.collection("studentSummaries").get();
      const summariesToClear = summariesSnap.docs.filter(
        (doc) => Boolean(doc.get("linkedUid")) || doc.get("isVerified") === true || Boolean(doc.get("email"))
      );
      for (const chunk of chunkArray(summariesToClear, 400)) {
        const batch = db.batch();
        chunk.forEach((doc) => {
          batch.set(
            doc.ref,
            { linkedUid: null, isVerified: false, email: "", lastUpdated: now },
            { merge: true }
          );
        });
        await batch.commit();
      }
      await invalidateDashboardCache();
      await recordAuditLog({
        action: "STUDENT_LOGINS_CLEARED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: `Deleted all student login details: ${deletedAuthUsers} Firebase Auth accounts, ${userDocsToDelete.length} user profiles, cleared ${rosterToClear.length} roster links & ${summariesToClear.length} summary links (roster, faculties, events & attendance preserved).`,
        affectedRecords: deletedAuthUsers + userDocsToDelete.length + rosterToClear.length
      });
      return jsonResponse(200, {
        deletedAuthUsers,
        deletedUserDocs: userDocsToDelete.length,
        clearedRosterLinks: rosterToClear.length,
        clearedSummaries: summariesToClear.length,
        message: `Deleted ${deletedAuthUsers} student login accounts, ${userDocsToDelete.length} student profiles, and cleared ${rosterToClear.length} email/account links. All student roster, faculty, event, and attendance records were preserved.`
      });
    }
    const current = await getAttendancePolicy();
    if (body.action === "recalculate_summaries") {
      const targetSemesterId = (body.semesterId || current.activeSemesterId).trim().toLowerCase();
      const excSync = await reconcileSemesterExcAttendance(targetSemesterId, current);
      const recalc2 = await recalculateSemesterSummaries(targetSemesterId, current);
      await invalidateDashboardCache(targetSemesterId);
      await recordAuditLog({
        action: "SUMMARIES_RECALCULATED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        semesterId: targetSemesterId,
        description: `Reconciled EXC attendance & summaries for ${targetSemesterId}: ${excSync.updatedEvents} event count(s) synced, ${excSync.removedStrayAttendance} non-EXC attendance doc(s) removed, ${recalc2.updatedSummaries + excSync.updatedSummaries} summary record(s) updated.`,
        affectedRecords: recalc2.updatedSummaries + excSync.updatedSummaries + excSync.updatedEvents + excSync.removedStrayAttendance
      });
      return jsonResponse(200, {
        ...recalc2,
        ...excSync,
        message: `Synced EXC attendance for ${targetSemesterId}: ${excSync.updatedEvents} event(s) updated, ${excSync.removedStrayAttendance} non-EXC record(s) removed, and ${recalc2.updatedSummaries + excSync.updatedSummaries} summaries recalculated.`
      });
    }
    const eligibleStatuses = Array.isArray(body.eligibleStatuses) ? body.eligibleStatuses.filter(
      (s) => EVENT_STATUSES.includes(s)
    ) : current.eligibleStatuses;
    if (eligibleStatuses.length === 0) {
      throw new HttpError(
        400,
        "At least one eligible event status must be selected.",
        "INVALID_POLICY"
      );
    }
    const semesters = await listSemesters();
    const targetSemId = (body.activeSemesterId || current.activeSemesterId).trim().toLowerCase();
    const matchedSem = semesters.find((s) => s.semesterId === targetSemId);
    const nextPolicy = await saveAttendancePolicy(
      {
        activeSemesterId: matchedSem?.semesterId ?? targetSemId,
        activeSemester: matchedSem?.semesterName ?? body.activeSemester ?? current.activeSemester,
        availableSemesters: semesters.map((s) => s.semesterName),
        calculationMode: body.calculationMode ?? current.calculationMode,
        eligibleStatuses,
        targetCreditHours: Number(body.targetCreditHours ?? current.targetCreditHours),
        minimumAttendancePercent: Number(
          body.minimumAttendancePercent ?? current.minimumAttendancePercent
        )
      },
      authCtx.uid
    );
    const recalc = await recalculateSemesterSummaries(nextPolicy.activeSemesterId, nextPolicy);
    await invalidateDashboardCache(nextPolicy.activeSemesterId);
    await recordAuditLog({
      action: "POLICY_UPDATED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: nextPolicy.activeSemesterId,
      description: `Updated attendance policy: semester="${nextPolicy.activeSemester}", mode=${nextPolicy.calculationMode}, eligible=[${nextPolicy.eligibleStatuses.join(", ")}], min=${nextPolicy.minimumAttendancePercent}%. Recomputed ${recalc.updatedSummaries} summaries.`,
      affectedRecords: 1 + recalc.updatedSummaries
    });
    return jsonResponse(200, {
      policy: nextPolicy,
      message: `Attendance policy saved and ${recalc.updatedSummaries} student summaries updated.`
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/archive-event.ts
var handler2 = async (event) => {
  try {
    requireMethod(event, ["POST"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "manage_events"
    });
    const body = parseJsonBody(event);
    const eventId = (body.eventId ?? "").trim();
    const action = body.action ?? "archive";
    if (!eventId) {
      throw new HttpError(400, "Event ID is required.", "MISSING_EVENT_ID");
    }
    const db = getAdminDb();
    const docRef = db.collection("events").doc(eventId);
    const [snap, policy] = await Promise.all([docRef.get(), getAttendancePolicy()]);
    if (!snap.exists) {
      throw new HttpError(404, "Event not found.", "EVENT_NOT_FOUND");
    }
    const existing = snap.data();
    const semesterId = (existing.semesterId || policy.activeSemesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (action === "delete") {
      const [attSnap, semesterDoc] = await Promise.all([
        db.collection("attendance").where("eventId", "==", eventId).get(),
        getSemesterById(semesterId)
      ]);
      const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
      const attDocs = attSnap.docs;
      let removedAttendanceCount = 0;
      if (attDocs.length > 0) {
        const affectedRegNos = Array.from(
          new Set(
            attDocs.map(
              (d) => normalizeRegistrationNumber(d.get("registrationNumber") || "")
            ).filter(Boolean)
          )
        );
        const summaryIds = affectedRegNos.map(
          (regNo) => buildStudentSummaryDocId(semesterId, regNo)
        );
        const summaryMap = await fetchDocsInChunks(
          "studentSummaries",
          summaryIds
        );
        for (const chunk of chunkArray(attDocs, 180)) {
          const batch = db.batch();
          for (const doc of chunk) {
            const rec = doc.data();
            batch.delete(doc.ref);
            removedAttendanceCount += 1;
            const regNo = normalizeRegistrationNumber(rec.registrationNumber || "");
            const summaryId = buildStudentSummaryDocId(semesterId, regNo);
            const prevSummary = summaryMap.get(summaryId);
            if (prevSummary && rec.attendanceStatus === "Present") {
              const removedHours = Number(rec.creditHoursSnapshot) || 0;
              const nextEventsAttended = Math.max(0, (prevSummary.eventsAttended ?? 0) - 1);
              const nextTotalHours = Math.max(
                0,
                Math.round(((prevSummary.totalCreditHours ?? 0) - removedHours) * 100) / 100
              );
              const computed = computePercentageFromCounters({
                eventsAttended: nextEventsAttended,
                eligibleEventCount,
                totalCreditHours: nextTotalHours,
                policy
              });
              batch.set(
                db.collection("studentSummaries").doc(summaryId),
                {
                  eventsAttended: nextEventsAttended,
                  totalCreditHours: nextTotalHours,
                  eligibleEventCount,
                  attendancePercentage: computed.attendancePercentage,
                  lastUpdated: now
                },
                { merge: true }
              );
            }
          }
          await batch.commit();
        }
      }
      await docRef.delete();
      await Promise.all([
        recalculateSemesterSummaries(semesterId, policy),
        invalidateDashboardCache(semesterId),
        recordAuditLog({
          action: "EVENT_DELETED",
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          eventId,
          semesterId,
          description: removedAttendanceCount > 0 ? `Deleted event "${existing.eventName}" and removed ${removedAttendanceCount} marked attendance record(s).` : `Deleted event "${existing.eventName}" (no attendance records present).`,
          affectedRecords: 1 + removedAttendanceCount
        })
      ]);
      return jsonResponse(200, {
        eventId,
        deleted: true,
        removedAttendanceCount,
        message: removedAttendanceCount > 0 ? `Deleted "${existing.eventName}" and removed ${removedAttendanceCount} marked attendance record(s).` : "Event deleted successfully."
      });
    }
    const nextStatus = action === "restore" ? "Published" : "Archived";
    await docRef.update({
      status: nextStatus,
      updatedAt: now
    });
    const recalc = await recalculateSemesterSummaries(semesterId, policy);
    await invalidateDashboardCache(semesterId);
    await recordAuditLog({
      action: action === "restore" ? "EVENT_UPDATED" : "EVENT_ARCHIVED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId,
      semesterId,
      description: `${action === "restore" ? "Restored" : "Archived"} event "${existing.eventName}" (status -> ${nextStatus}). Recalculated ${recalc.updatedSummaries} student summary record(s).`,
      affectedRecords: 1 + recalc.updatedSummaries
    });
    return jsonResponse(200, {
      event: {
        ...existing,
        status: nextStatus,
        updatedAt: now
      },
      message: action === "restore" ? "Event restored to Published status and attendance summaries recalculated." : "Event archived successfully. Historical attendance preserved and summaries updated."
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/auth-session.ts
var handler3 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    const authCtx = await authenticateRequest(event);
    const [policy, semesters] = await Promise.all([
      getAttendancePolicy(),
      listSemesters()
    ]);
    let userProfile = authCtx.userProfile;
    if (userProfile.isVerified && userProfile.registrationNumber) {
      const rosterSnap = await getAdminDb().collection("studentRoster").doc(userProfile.registrationNumber).get();
      if (rosterSnap.exists) {
        const roster = rosterSnap.data();
        userProfile = {
          ...userProfile,
          displayName: roster.studentName || userProfile.displayName,
          programme: roster.programme || userProfile.programme || "",
          facultyId: roster.facultyId || userProfile.facultyId || null,
          facultyName: roster.facultyName || userProfile.facultyName || "",
          department: roster.department || userProfile.department,
          academicYear: roster.academicYear || userProfile.academicYear
        };
      }
    }
    const response = {
      user: userProfile,
      policy,
      semesters,
      isAdmin: authCtx.isAdmin,
      adminRole: authCtx.adminRole
    };
    return jsonResponse(200, response);
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/create-event.ts
var handler4 = async (event) => {
  try {
    requireMethod(event, ["POST"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "manage_events"
    });
    const body = parseJsonBody(event);
    const policy = await getAttendancePolicy();
    const targetSemesterId = (body.semesterId || policy.activeSemesterId).trim().toLowerCase();
    const semesterDoc = await getSemesterById(targetSemesterId);
    if (!semesterDoc) {
      throw new HttpError(
        400,
        `Semester "${targetSemesterId}" does not exist. Create it under Admin Settings -> Semesters first.`,
        "INVALID_SEMESTER"
      );
    }
    const validation = validateEventPayload({
      ...body,
      semesterId: semesterDoc.semesterId,
      semester: semesterDoc.semesterName
    });
    if (!validation.valid || !validation.data) {
      throw new HttpError(400, validation.errors.join(" "), "VALIDATION_ERROR", {
        errors: validation.errors
      });
    }
    const db = getAdminDb();
    const docRef = db.collection("events").doc();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newEvent = {
      eventId: docRef.id,
      ...validation.data,
      attendanceCount: 0,
      totalHoursDistributed: 0,
      createdBy: authCtx.uid,
      createdAt: now,
      updatedAt: now
    };
    await docRef.set(newEvent);
    await Promise.all([
      recalculateSemesterSummaries(newEvent.semesterId, policy),
      invalidateDashboardCache(newEvent.semesterId),
      recordAuditLog({
        action: "EVENT_CREATED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        eventId: newEvent.eventId,
        semesterId: newEvent.semesterId,
        description: `Created event "${newEvent.eventName}" in ${newEvent.semester} (${newEvent.eventDate}, ${newEvent.creditHours} EXC hrs, status: ${newEvent.status}).`,
        affectedRecords: 1
      })
    ]);
    return jsonResponse(201, {
      event: newEvent,
      message: "Event created successfully."
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/export-attendance.ts
import * as XLSX from "xlsx";
function buildExcelBuffer(sheetName, headers, rows) {
  const aoa = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet["!cols"] = headers.map((header, colIdx) => {
    const maxLen = Math.max(
      header.length,
      ...rows.slice(0, 500).map((r) => String(r[colIdx] ?? "").length)
    );
    return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  return XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
}
var handler5 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "export_reports"
    });
    const type = event.queryStringParameters?.type?.trim() || "complete";
    const policy = await getAttendancePolicy();
    const semesterIdParam = event.queryStringParameters?.semesterId?.trim().toLowerCase() || policy.activeSemesterId;
    const eventIdParam = event.queryStringParameters?.eventId?.trim() || "";
    const facultyIdParam = (event.queryStringParameters?.facultyId ?? "").trim().toLowerCase();
    const dateFrom = event.queryStringParameters?.dateFrom?.trim() || "";
    const dateTo = event.queryStringParameters?.dateTo?.trim() || "";
    const allowedTypes = [
      "complete",
      "event-wise",
      "student-wise",
      "credit-summary"
    ];
    if (!allowedTypes.includes(type)) {
      throw new HttpError(400, `Unsupported export type: ${type}`, "INVALID_EXPORT_TYPE");
    }
    const db = getAdminDb();
    const dateTag = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    await recordAuditLog({
      action: "REPORT_EXPORTED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId: eventIdParam && eventIdParam !== "ALL" ? eventIdParam : null,
      semesterId: semesterIdParam === "all" ? null : semesterIdParam,
      description: `Exported "${type}" Excel (.xlsx) report (semester: ${semesterIdParam}).`,
      affectedRecords: 0
    });
    if (type === "event-wise") {
      let eventsQuery = db.collection("events");
      if (semesterIdParam !== "all") {
        eventsQuery = eventsQuery.where("semesterId", "==", semesterIdParam);
      }
      const eventsSnap = await eventsQuery.get();
      let events = eventsSnap.docs.map((doc) => ({
        ...doc.data(),
        eventId: doc.id,
        attendanceCount: Number(doc.get("attendanceCount") ?? 0),
        totalHoursDistributed: Number(doc.get("totalHoursDistributed") ?? 0)
      }));
      if (eventIdParam && eventIdParam !== "ALL") {
        events = events.filter((e) => e.eventId === eventIdParam);
      }
      if (dateFrom) events = events.filter((e) => e.eventDate >= dateFrom);
      if (dateTo) events = events.filter((e) => e.eventDate <= dateTo);
      events.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
      const buf2 = buildExcelBuffer(
        "Event Attendance",
        [
          "S.No",
          "Event ID",
          "Event Name",
          "Event Date",
          "Category",
          "Venue",
          "Semester",
          "Status",
          "Credit Hours per Student",
          "Students Attended",
          "Total EXC Hours Distributed"
        ],
        events.map((e, idx) => [
          idx + 1,
          e.eventId,
          e.eventName,
          e.eventDate,
          e.category,
          e.venue,
          e.semester,
          e.status,
          e.creditHours,
          e.attendanceCount,
          Math.round((e.totalHoursDistributed ?? e.attendanceCount * e.creditHours) * 100) / 100
        ])
      );
      return excelResponse(`nss-exc-event-wise-attendance-${dateTag}.xlsx`, buf2);
    }
    if (type === "student-wise" || type === "credit-summary") {
      const targetSemesterId = semesterIdParam === "all" ? policy.activeSemesterId : semesterIdParam;
      const [semesterDoc, rosterSnap2, summariesSnap] = await Promise.all([
        getSemesterById(targetSemesterId),
        db.collection("studentRoster").orderBy("registrationNumber", "asc").get(),
        db.collection("studentSummaries").where("semesterId", "==", targetSemesterId).get()
      ]);
      const summaryByRegNo = /* @__PURE__ */ new Map();
      summariesSnap.docs.forEach((doc) => {
        const s = doc.data();
        summaryByRegNo.set(s.registrationNumber, s);
      });
      let rosterEntries = rosterSnap2.docs.map((doc) => {
        const data = doc.data();
        const semFac = data.semesterFaculties?.[targetSemesterId];
        return {
          ...data,
          registrationNumber: doc.id,
          facultyId: semFac?.facultyId ?? (targetSemesterId === DEFAULT_SEMESTER_ID || data.semesterId === targetSemesterId ? data.facultyId : "") ?? "",
          facultyName: semFac?.facultyName ?? (targetSemesterId === DEFAULT_SEMESTER_ID || data.semesterId === targetSemesterId ? data.facultyName : "") ?? ""
        };
      }).filter((stu) => isStudentInSemesterRoster(stu, targetSemesterId));
      if (facultyIdParam && facultyIdParam !== "all") {
        rosterEntries = rosterEntries.filter((stu) => stu.facultyId === facultyIdParam);
      }
      if (type === "student-wise") {
        const buf3 = buildExcelBuffer(
          "Student Attendance",
          [
            "S.No",
            "Programme",
            "Register No",
            "Name",
            "School",
            "NSS Faculty",
            "Semester",
            "Account Verified",
            "Events Attended",
            "Total EXC Credit Hours"
          ],
          rosterEntries.map((stu, idx) => {
            const sum = summaryByRegNo.get(stu.registrationNumber);
            return [
              idx + 1,
              stu.programme || "",
              stu.registrationNumber,
              stu.studentName || "",
              stu.department || "",
              stu.facultyName || "",
              semesterDoc?.semesterName ?? targetSemesterId,
              stu.linkedUid ? "Yes" : "No",
              sum?.eventsAttended ?? 0,
              sum?.totalCreditHours ?? 0
            ];
          })
        );
        return excelResponse(`nss-exc-student-wise-attendance-${dateTag}.xlsx`, buf3);
      }
      const buf2 = buildExcelBuffer(
        "Credit Hour Summary",
        [
          "S.No",
          "Programme",
          "Register No",
          "Name",
          "School",
          "NSS Faculty",
          "Semester",
          "Total EXC Credit Hours Earned",
          "Events Attended",
          "Last Updated"
        ],
        rosterEntries.map((stu, idx) => {
          const sum = summaryByRegNo.get(stu.registrationNumber);
          return [
            idx + 1,
            stu.programme || "",
            stu.registrationNumber,
            stu.studentName || "",
            stu.department || "",
            stu.facultyName || "",
            semesterDoc?.semesterName ?? targetSemesterId,
            sum?.totalCreditHours ?? 0,
            sum?.eventsAttended ?? 0,
            sum?.lastUpdated ?? ""
          ];
        })
      );
      return excelResponse(`nss-exc-credit-hour-summary-${dateTag}.xlsx`, buf2);
    }
    let attQuery = db.collection("attendance");
    if (eventIdParam && eventIdParam !== "ALL") {
      attQuery = attQuery.where("eventId", "==", eventIdParam);
    } else if (semesterIdParam !== "all") {
      attQuery = attQuery.where("semesterId", "==", semesterIdParam);
    }
    const [attSnap, rosterSnap] = await Promise.all([
      attQuery.get(),
      db.collection("studentRoster").select(
        "studentName",
        "programme",
        "department",
        "facultyId",
        "facultyName",
        "semesterId",
        "semesterIds",
        "semesterFaculties",
        "isActive"
      ).get()
    ]);
    const rosterEntryByRegNo = /* @__PURE__ */ new Map();
    rosterSnap.docs.forEach((doc) => {
      rosterEntryByRegNo.set(doc.id, {
        ...doc.data(),
        registrationNumber: doc.id
      });
    });
    const getSemesterFacultyForRecord = (entry, recSemId) => {
      if (!entry) return { facultyId: "", facultyName: "" };
      const semFac = entry.semesterFaculties?.[recSemId];
      if (semFac) return semFac;
      if (recSemId === DEFAULT_SEMESTER_ID || entry.semesterId === recSemId) {
        return { facultyId: entry.facultyId ?? "", facultyName: entry.facultyName ?? "" };
      }
      return { facultyId: "", facultyName: "" };
    };
    let records = attSnap.docs.map((doc) => ({
      ...doc.data(),
      attendanceId: doc.id
    })).filter((r) => {
      const recSemId = (r.semesterId || (semesterIdParam !== "all" ? semesterIdParam : DEFAULT_SEMESTER_ID)).trim().toLowerCase();
      return isStudentInSemesterRoster(rosterEntryByRegNo.get(r.registrationNumber), recSemId);
    });
    if (facultyIdParam && facultyIdParam !== "all") {
      records = records.filter((r) => {
        const recSemId = (r.semesterId || (semesterIdParam !== "all" ? semesterIdParam : DEFAULT_SEMESTER_ID)).trim().toLowerCase();
        const fac = getSemesterFacultyForRecord(
          rosterEntryByRegNo.get(r.registrationNumber),
          recSemId
        );
        return fac.facultyId === facultyIdParam;
      });
    }
    if (dateFrom) {
      records = records.filter((r) => !r.eventDateSnapshot || r.eventDateSnapshot >= dateFrom);
    }
    if (dateTo) {
      records = records.filter((r) => !r.eventDateSnapshot || r.eventDateSnapshot <= dateTo);
    }
    records.sort((a, b) => {
      const d = (b.eventDateSnapshot || "").localeCompare(a.eventDateSnapshot || "");
      if (d !== 0) return d;
      return a.registrationNumber.localeCompare(b.registrationNumber);
    });
    const buf = buildExcelBuffer(
      "Complete Attendance",
      [
        "S.No",
        "Programme",
        "Register No",
        "Name",
        "School",
        "NSS Faculty",
        "Event Name",
        "Event Date",
        "Semester",
        "EXC Credit Hours",
        "Attendance Status",
        "Uploaded At"
      ],
      records.map((r, idx) => {
        const entry = rosterEntryByRegNo.get(r.registrationNumber);
        const recSemId = (r.semesterId || (semesterIdParam !== "all" ? semesterIdParam : DEFAULT_SEMESTER_ID)).trim().toLowerCase();
        const fac = getSemesterFacultyForRecord(entry, recSemId);
        return [
          idx + 1,
          entry?.programme ?? "",
          r.registrationNumber,
          entry?.studentName ?? "",
          entry?.department ?? "",
          fac.facultyName,
          r.eventNameSnapshot,
          r.eventDateSnapshot,
          r.semesterSnapshot,
          r.creditHoursSnapshot,
          r.attendanceStatus,
          r.uploadedAt
        ];
      })
    );
    return excelResponse(`nss-exc-complete-attendance-${dateTag}.xlsx`, buf);
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/get-admin-dashboard.ts
var handler6 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    await authenticateRequest(event, { requireAdmin: true });
    const policy = await getAttendancePolicy();
    const semesterId = event.queryStringParameters?.semesterId?.trim().toLowerCase() || policy.activeSemesterId;
    const dateFrom = event.queryStringParameters?.dateFrom?.trim() || void 0;
    const dateTo = event.queryStringParameters?.dateTo?.trim() || void 0;
    const forceRefresh = event.queryStringParameters?.refresh === "1";
    const dashboard = await computeAdminDashboardData({
      semesterId: semesterId === "all" ? "ALL" : semesterId,
      policy,
      dateFrom,
      dateTo,
      forceRefresh
    });
    return jsonResponse(200, dashboard);
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/get-event-attendance.ts
var handler7 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "view_students"
    });
    const eventId = event.queryStringParameters?.eventId?.trim();
    if (!eventId) {
      throw new HttpError(400, "eventId query parameter is required.", "MISSING_EVENT_ID");
    }
    const search = (event.queryStringParameters?.search ?? "").trim().toLowerCase();
    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? "25") || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
    const db = getAdminDb();
    const eventSnap = await db.collection("events").doc(eventId).get();
    const eventData = eventSnap.exists ? eventSnap.data() : null;
    const eventSemesterId = (eventData?.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
    const resolveFacultyName = (stu) => {
      if (!stu) return "";
      const semFac = stu.semesterFaculties?.[eventSemesterId];
      if (semFac?.facultyName) return semFac.facultyName;
      if (eventSemesterId === DEFAULT_SEMESTER_ID || stu.semesterId === eventSemesterId) {
        return stu.facultyName || "";
      }
      return "";
    };
    const baseQuery = db.collection("attendance").where("eventId", "==", eventId);
    if (search) {
      const allSnap = await baseQuery.get();
      const allRecords = allSnap.docs.map((doc) => ({
        ...doc.data(),
        attendanceId: doc.id
      }));
      const rosterMap2 = await fetchDocsInChunks(
        "studentRoster",
        allRecords.map((r) => r.registrationNumber)
      );
      const matched = allRecords.filter(
        (rec) => isStudentInSemesterRoster(rosterMap2.get(rec.registrationNumber), eventSemesterId)
      ).map((rec) => {
        const stu = rosterMap2.get(rec.registrationNumber);
        return {
          ...rec,
          studentName: stu?.studentName || "",
          programme: stu?.programme || "",
          email: stu?.email || "",
          department: stu?.department || "",
          facultyName: resolveFacultyName(stu)
        };
      }).filter(
        (item) => item.registrationNumber.toLowerCase().includes(search) || item.studentName.toLowerCase().includes(search) || item.facultyName.toLowerCase().includes(search) || item.department.toLowerCase().includes(search)
      ).sort((a, b) => a.registrationNumber.localeCompare(b.registrationNumber));
      const offset = cursorValues && typeof cursorValues[0] === "number" && cursorValues[0] >= 0 ? cursorValues[0] : 0;
      const items2 = matched.slice(offset, offset + pageSize);
      const hasMore2 = offset + pageSize < matched.length;
      const nextCursor2 = hasMore2 ? encodeCursor([offset + pageSize]) : null;
      return jsonResponse(200, {
        eventId,
        items: items2,
        totalCount: matched.length,
        pageSize,
        nextCursor: nextCursor2,
        hasMore: hasMore2
      });
    }
    const countSnap = await baseQuery.count().get();
    let orderedQuery = baseQuery.orderBy("uploadedAt", "desc");
    if (cursorValues && cursorValues.length === 1 && typeof cursorValues[0] === "string") {
      orderedQuery = orderedQuery.startAfter(cursorValues[0]);
    }
    const snap = await orderedQuery.limit(pageSize + 1).get();
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const records = pageDocs.map((doc) => ({
      ...doc.data(),
      attendanceId: doc.id
    }));
    const rosterMap = await fetchDocsInChunks(
      "studentRoster",
      records.map((r) => r.registrationNumber)
    );
    const items = records.filter(
      (rec) => isStudentInSemesterRoster(rosterMap.get(rec.registrationNumber), eventSemesterId)
    ).map((rec) => {
      const stu = rosterMap.get(rec.registrationNumber);
      return {
        ...rec,
        studentName: stu?.studentName || "",
        programme: stu?.programme || "",
        email: stu?.email || "",
        department: stu?.department || "",
        facultyName: resolveFacultyName(stu)
      };
    });
    const last = records[records.length - 1];
    const nextCursor = hasMore && last ? encodeCursor([last.uploadedAt]) : null;
    return jsonResponse(200, {
      eventId,
      items,
      totalCount: countSnap.data().count,
      pageSize,
      nextCursor,
      hasMore
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/lib/rateLimit.ts
var buckets = /* @__PURE__ */ new Map();
function enforceRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = buckets.get(key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => ts > windowStart);
  if (recent.length >= maxRequests) {
    const retryAfterSeconds = Math.ceil((recent[0] + windowMs - now) / 1e3);
    throw new HttpError(
      429,
      `Too many requests. Please wait ${Math.max(1, retryAfterSeconds)} seconds and try again.`,
      "RATE_LIMITED"
    );
  }
  recent.push(now);
  buckets.set(key, { timestamps: recent });
  if (buckets.size > 5e3) {
    for (const [bucketKey, bucket] of buckets.entries()) {
      if (bucket.timestamps.length === 0 || bucket.timestamps[bucket.timestamps.length - 1] <= windowStart) {
        buckets.delete(bucketKey);
      }
    }
  }
}

// netlify/functions/get-student-attendance.ts
var handler8 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    const authCtx = await authenticateRequest(event);
    enforceRateLimit(`student-attendance:${authCtx.uid}`, 120, 5 * 60 * 1e3);
    const requestedRegNo = event.queryStringParameters?.registrationNumber?.trim();
    const semesterIdParam = event.queryStringParameters?.semesterId?.trim().toLowerCase();
    const statusParam = (event.queryStringParameters?.status ?? "ALL").trim();
    const searchParam = event.queryStringParameters?.search?.trim().toLowerCase() ?? "";
    const sortDir = event.queryStringParameters?.sort === "asc" ? "asc" : "desc";
    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? "25") || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
    const offset = cursorValues && typeof cursorValues[0] === "number" && cursorValues[0] >= 0 ? cursorValues[0] : 0;
    const targetRegNo = requestedRegNo ? normalizeRegistrationNumber(requestedRegNo) : authCtx.userProfile.registrationNumber ? normalizeRegistrationNumber(authCtx.userProfile.registrationNumber) : "";
    if (!targetRegNo) {
      throw new HttpError(
        400,
        "Please enter a Registration Number to view attendance.",
        "MISSING_REG_NO"
      );
    }
    if (!isValidVitRegistrationNumber(targetRegNo)) {
      throw new HttpError(
        400,
        "Invalid Registration Number format. Expected format like 23MID0283 or 25BBA0017.",
        "INVALID_FORMAT"
      );
    }
    const db = getAdminDb();
    const rosterSnap = await db.collection("studentRoster").doc(targetRegNo).get();
    if (!rosterSnap.exists && !authCtx.isAdmin) {
      throw new HttpError(
        404,
        "This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.",
        "NOT_FOUND_IN_ROSTER"
      );
    }
    const rosterEntry = rosterSnap.exists ? rosterSnap.data() : void 0;
    if (semesterIdParam && semesterIdParam !== "all" && !isStudentInSemesterRoster(rosterEntry, semesterIdParam)) {
      return jsonResponse(200, {
        registrationNumber: targetRegNo,
        records: [],
        totalRecords: 0,
        presentCount: 0,
        absentCount: 0,
        totalCreditHours: 0,
        totalPossibleCreditHours: 0,
        pageSize,
        nextCursor: null,
        hasMore: false
      });
    }
    let attQuery = db.collection("attendance").where("registrationNumber", "==", targetRegNo);
    let eventsQuery = db.collection("events");
    if (semesterIdParam && semesterIdParam !== "all") {
      attQuery = attQuery.where("semesterId", "==", semesterIdParam);
      eventsQuery = eventsQuery.where("semesterId", "==", semesterIdParam);
    }
    const [attSnap, eventsSnap] = await Promise.all([attQuery.get(), eventsQuery.get()]);
    const presentRecords = attSnap.docs.map((doc) => ({
      ...doc.data(),
      attendanceId: doc.id,
      attendanceStatus: "Present"
    }));
    const attendedEventIds = new Set(presentRecords.map((r) => r.eventId));
    const absentRecords = [];
    let eligibleEventHoursSum = 0;
    eventsSnap.docs.forEach((doc) => {
      const evt = doc.data();
      const eventId = doc.id;
      const isPublishedOrCompleted = evt.status === "Published" || evt.status === "Completed";
      if (!isPublishedOrCompleted || evt.eligibleForAttendance === false) {
        return;
      }
      eligibleEventHoursSum += Number(evt.creditHours) || 0;
      if (attendedEventIds.has(eventId)) {
        return;
      }
      absentRecords.push({
        attendanceId: `absent_${eventId}_${targetRegNo}`,
        eventId,
        semesterId: evt.semesterId,
        eventNameSnapshot: evt.eventName,
        eventDateSnapshot: evt.eventDate,
        categorySnapshot: evt.category || "NSS Activity",
        semesterSnapshot: evt.semester,
        registrationNumber: targetRegNo,
        creditHoursSnapshot: 0,
        eventCreditHours: evt.creditHours,
        attendanceStatus: "Absent",
        markedBy: "",
        uploadedAt: ""
      });
    });
    const presentCount = presentRecords.length;
    const absentCount = absentRecords.length;
    const totalCreditHours = Math.round(
      presentRecords.reduce((s, r) => s + (Number(r.creditHoursSnapshot) || 0), 0) * 100
    ) / 100;
    const totalPossibleCreditHours = Math.max(
      totalCreditHours,
      Math.round(eligibleEventHoursSum * 100) / 100
    );
    let combined = statusParam === "Present" ? presentRecords : statusParam === "Absent" ? absentRecords : [...presentRecords, ...absentRecords];
    if (searchParam) {
      combined = combined.filter(
        (rec) => (rec.eventNameSnapshot || "").toLowerCase().includes(searchParam) || (rec.categorySnapshot || "").toLowerCase().includes(searchParam)
      );
    }
    combined.sort((a, b) => {
      const dateCmp = sortDir === "asc" ? (a.eventDateSnapshot || "").localeCompare(b.eventDateSnapshot || "") : (b.eventDateSnapshot || "").localeCompare(a.eventDateSnapshot || "");
      if (dateCmp !== 0) return dateCmp;
      return (a.eventNameSnapshot || "").localeCompare(b.eventNameSnapshot || "");
    });
    const totalRecords = combined.length;
    const pageRecords = combined.slice(offset, offset + pageSize);
    const hasMore = offset + pageSize < totalRecords;
    const nextCursor = hasMore ? encodeCursor([offset + pageSize]) : null;
    return jsonResponse(200, {
      registrationNumber: targetRegNo,
      records: pageRecords,
      totalRecords,
      presentCount,
      absentCount,
      totalCreditHours,
      totalPossibleCreditHours,
      pageSize,
      nextCursor,
      hasMore
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/get-student-records.ts
var handler9 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "view_students"
    });
    const policy = await getAttendancePolicy();
    const semesterId = event.queryStringParameters?.semesterId?.trim().toLowerCase() || policy.activeSemesterId;
    const search = (event.queryStringParameters?.search ?? "").trim();
    const facultyId = (event.queryStringParameters?.facultyId ?? "").trim().toLowerCase();
    const pctFilter = (event.queryStringParameters?.pctFilter ?? "ALL").trim();
    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? "25") || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
    const db = getAdminDb();
    const semesterDoc = await getSemesterById(semesterId);
    const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
    if (pctFilter !== "ALL" && !search) {
      let baseQuery = db.collection("studentSummaries").where("semesterId", "==", semesterId);
      if (facultyId && facultyId !== "all") {
        baseQuery = baseQuery.where("facultyId", "==", facultyId);
      }
      if (pctFilter === "75+") {
        baseQuery = baseQuery.where("attendancePercentage", ">=", 75);
      } else if (pctFilter === "50-74") {
        baseQuery = baseQuery.where("attendancePercentage", ">=", 50).where("attendancePercentage", "<", 75);
      } else if (pctFilter === "<50") {
        baseQuery = baseQuery.where("attendancePercentage", "<", 50);
      } else if (pctFilter === "0") {
        baseQuery = baseQuery.where("attendancePercentage", "==", 0);
      }
      const countSnap2 = await baseQuery.count().get();
      let orderedQuery = baseQuery.orderBy("attendancePercentage", "desc").orderBy("registrationNumber", "asc");
      if (cursorValues && cursorValues.length === 2) {
        orderedQuery = orderedQuery.startAfter(cursorValues[0], cursorValues[1]);
      }
      const snap = await orderedQuery.limit(pageSize + 1).get();
      const hasMore2 = snap.docs.length > pageSize;
      const pageDocs2 = hasMore2 ? snap.docs.slice(0, pageSize) : snap.docs;
      const items2 = pageDocs2.map((doc) => {
        const s = doc.data();
        return {
          registrationNumber: s.registrationNumber,
          studentName: s.studentName || "",
          programme: s.programme || "",
          email: s.email,
          facultyId: s.facultyId || "",
          facultyName: s.facultyName || "",
          department: s.department || "",
          academicYear: s.academicYear || "",
          semesterId: s.semesterId,
          isActive: s.isActive !== false,
          isVerified: Boolean(s.isVerified),
          linkedUid: s.linkedUid ?? null,
          eventsAttended: s.eventsAttended ?? 0,
          totalCreditHours: s.totalCreditHours ?? 0,
          attendancePercentage: s.attendancePercentage ?? 0,
          eligibleEventsCount: eligibleEventCount,
          lastUpdated: s.lastUpdated
        };
      });
      const lastItem = items2[items2.length - 1];
      const nextCursor2 = hasMore2 && lastItem ? encodeCursor([lastItem.attendancePercentage, lastItem.registrationNumber]) : null;
      const response2 = {
        items: items2,
        totalCount: countSnap2.data().count,
        pageSize,
        nextCursor: nextCursor2,
        hasMore: hasMore2
      };
      return jsonResponse(200, response2);
    }
    const isEmailSearch = search.includes("@");
    if (semesterId !== DEFAULT_SEMESTER_ID) {
      const [byArraySnap, byDirectSnap] = await Promise.all([
        db.collection("studentRoster").where("semesterIds", "array-contains", semesterId).get(),
        db.collection("studentRoster").where("semesterId", "==", semesterId).get()
      ]);
      const mergedByReg = /* @__PURE__ */ new Map();
      for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
        const data = doc.data();
        if (!isStudentInSemesterRoster(data, semesterId)) continue;
        const semFac = data.semesterFaculties?.[semesterId];
        mergedByReg.set(doc.id, {
          ...data,
          registrationNumber: doc.id,
          facultyId: semFac?.facultyId ?? (data.semesterId === semesterId ? data.facultyId : "") ?? "",
          facultyName: semFac?.facultyName ?? (data.semesterId === semesterId ? data.facultyName : "") ?? ""
        });
      }
      let filtered = Array.from(mergedByReg.values());
      if (facultyId && facultyId !== "all") {
        filtered = filtered.filter((s) => s.facultyId === facultyId);
      }
      if (search) {
        if (isEmailSearch) {
          const lower = search.toLowerCase();
          filtered = filtered.filter((s) => (s.email || "").toLowerCase().startsWith(lower));
        } else {
          const upper = normalizeRegistrationNumber(search);
          filtered = filtered.filter((s) => s.registrationNumber.startsWith(upper));
        }
      }
      filtered.sort(
        (a, b) => isEmailSearch ? (a.email || "").localeCompare(b.email || "") : a.registrationNumber.localeCompare(b.registrationNumber)
      );
      const offset = cursorValues && typeof cursorValues[0] === "number" && cursorValues[0] >= 0 ? cursorValues[0] : 0;
      const totalCount2 = filtered.length;
      const pageEntries = filtered.slice(offset, offset + pageSize);
      const hasMore2 = offset + pageSize < totalCount2;
      const nextCursor2 = hasMore2 ? encodeCursor([offset + pageSize]) : null;
      const summaryIds2 = pageEntries.map(
        (r) => buildStudentSummaryDocId(semesterId, r.registrationNumber)
      );
      const summaryMap2 = await fetchDocsInChunks("studentSummaries", summaryIds2);
      const items2 = pageEntries.map((entry) => {
        const summary = summaryMap2.get(
          buildStudentSummaryDocId(semesterId, entry.registrationNumber)
        );
        return {
          registrationNumber: entry.registrationNumber,
          studentName: entry.studentName || summary?.studentName || "",
          programme: entry.programme || summary?.programme || "",
          email: entry.email || "",
          facultyId: entry.facultyId || "",
          facultyName: entry.facultyName || "",
          department: entry.department || summary?.department || "",
          academicYear: entry.academicYear || summary?.academicYear || "",
          semesterId,
          isActive: entry.isActive !== false,
          isVerified: Boolean(entry.linkedUid),
          linkedUid: entry.linkedUid ?? null,
          eventsAttended: summary?.eventsAttended ?? 0,
          totalCreditHours: summary?.totalCreditHours ?? 0,
          attendancePercentage: summary?.attendancePercentage ?? 0,
          eligibleEventsCount: eligibleEventCount,
          lastUpdated: summary?.lastUpdated
        };
      });
      return jsonResponse(200, {
        items: items2,
        totalCount: totalCount2,
        pageSize,
        nextCursor: nextCursor2,
        hasMore: hasMore2
      });
    }
    let rosterQuery = db.collection("studentRoster");
    if (facultyId && facultyId !== "all") {
      rosterQuery = rosterQuery.where("facultyId", "==", facultyId);
    }
    if (search) {
      if (isEmailSearch) {
        const lower = search.toLowerCase();
        rosterQuery = rosterQuery.where("email", ">=", lower).where("email", "<=", `${lower}\uF8FF`).orderBy("email", "asc");
      } else {
        const upper = normalizeRegistrationNumber(search);
        rosterQuery = rosterQuery.where("registrationNumber", ">=", upper).where("registrationNumber", "<=", `${upper}\uF8FF`).orderBy("registrationNumber", "asc");
      }
    } else {
      rosterQuery = rosterQuery.orderBy("registrationNumber", "asc");
    }
    const countSnap = await rosterQuery.count().get();
    let totalCount = countSnap.data().count;
    if ((!facultyId || facultyId === "all") && !search) {
      try {
        const otherSemSnap = await db.collection("studentRoster").where("semesterId", "!=", DEFAULT_SEMESTER_ID).count().get();
        totalCount = Math.max(0, totalCount - otherSemSnap.data().count);
      } catch {
      }
    }
    if (cursorValues && cursorValues.length === 1) {
      rosterQuery = rosterQuery.startAfter(cursorValues[0]);
    }
    const rosterSnap = await rosterQuery.limit(pageSize + 1).get();
    const hasMore = rosterSnap.docs.length > pageSize;
    const pageDocs = hasMore ? rosterSnap.docs.slice(0, pageSize) : rosterSnap.docs;
    const rosterEntries = pageDocs.map((doc) => ({
      ...doc.data(),
      registrationNumber: doc.id
    })).filter(
      (entry) => !entry.semesterId || entry.semesterId === DEFAULT_SEMESTER_ID || Boolean(entry.semesterFaculties?.[DEFAULT_SEMESTER_ID]) || Boolean(entry.semesterIds?.includes(DEFAULT_SEMESTER_ID))
    );
    const summaryIds = rosterEntries.map(
      (r) => buildStudentSummaryDocId(semesterId, r.registrationNumber)
    );
    const summaryMap = await fetchDocsInChunks(
      "studentSummaries",
      summaryIds
    );
    const items = rosterEntries.map((entry) => {
      const summaryId = buildStudentSummaryDocId(semesterId, entry.registrationNumber);
      const summary = summaryMap.get(summaryId);
      return {
        registrationNumber: entry.registrationNumber,
        studentName: entry.studentName || summary?.studentName || "",
        programme: entry.programme || summary?.programme || "",
        email: entry.email,
        facultyId: entry.facultyId || summary?.facultyId || "",
        facultyName: entry.facultyName || summary?.facultyName || "",
        department: entry.department || summary?.department || "",
        academicYear: entry.academicYear || summary?.academicYear || "",
        semesterId,
        isActive: entry.isActive !== false,
        isVerified: Boolean(entry.linkedUid),
        linkedUid: entry.linkedUid ?? null,
        eventsAttended: summary?.eventsAttended ?? 0,
        totalCreditHours: summary?.totalCreditHours ?? 0,
        attendancePercentage: summary?.attendancePercentage ?? 0,
        eligibleEventsCount: eligibleEventCount,
        lastUpdated: summary?.lastUpdated
      };
    });
    const lastDoc = pageDocs[pageDocs.length - 1];
    const lastRaw = lastDoc ? lastDoc.data() : null;
    const nextCursor = hasMore && lastDoc ? encodeCursor([isEmailSearch ? lastRaw?.email ?? "" : lastDoc.id]) : null;
    const response = {
      items,
      totalCount,
      pageSize,
      nextCursor,
      hasMore
    };
    return jsonResponse(200, response);
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/get-student-summary.ts
var handler10 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    const authCtx = await authenticateRequest(event);
    enforceRateLimit(`student-summary:${authCtx.uid}`, 120, 5 * 60 * 1e3);
    const requestedRegNo = event.queryStringParameters?.registrationNumber?.trim();
    const [policy, semesters] = await Promise.all([
      getAttendancePolicy(),
      listSemesters()
    ]);
    const semesterId = event.queryStringParameters?.semesterId?.trim().toLowerCase() || policy.activeSemesterId;
    const targetRegNo = requestedRegNo ? normalizeRegistrationNumber(requestedRegNo) : authCtx.userProfile.registrationNumber ? normalizeRegistrationNumber(authCtx.userProfile.registrationNumber) : "";
    if (!targetRegNo) {
      throw new HttpError(
        400,
        "Please enter a Registration Number to view attendance.",
        "MISSING_REG_NO"
      );
    }
    if (!isValidVitRegistrationNumber(targetRegNo)) {
      throw new HttpError(
        400,
        "Invalid Registration Number format. Expected format like 23MID0283 or 25BBA0017.",
        "INVALID_FORMAT"
      );
    }
    const db = getAdminDb();
    const [rosterSnap, eventsSnap] = await Promise.all([
      db.collection("studentRoster").doc(targetRegNo).get(),
      db.collection("events").where("semesterId", "==", semesterId).select("status", "eligibleForAttendance", "creditHours").get()
    ]);
    if (!rosterSnap.exists && !authCtx.isAdmin) {
      throw new HttpError(
        404,
        "This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.",
        "NOT_FOUND_IN_ROSTER"
      );
    }
    const rosterData = rosterSnap.exists ? rosterSnap.data() : void 0;
    if (rosterData && rosterData.isActive === false && !authCtx.isAdmin) {
      throw new HttpError(
        403,
        "This student roster record is currently inactive. Please contact your NSS Student coordinator.",
        "INACTIVE_ROSTER_RECORD"
      );
    }
    const eligibleStatuses = new Set(
      policy.eligibleStatuses.length > 0 ? policy.eligibleStatuses : ["Published", "Completed"]
    );
    let totalCreditHoursConducted = 0;
    let liveEligibleEventCount = 0;
    eventsSnap.docs.forEach((doc) => {
      const status = doc.get("status");
      const eligibleFlag = doc.get("eligibleForAttendance");
      if (eligibleStatuses.has(status) && eligibleFlag !== false) {
        liveEligibleEventCount += 1;
        totalCreditHoursConducted += Number(doc.get("creditHours")) || 0;
      }
    });
    totalCreditHoursConducted = Math.round(totalCreditHoursConducted * 100) / 100;
    const targetEmail = rosterData?.email ?? "";
    const linkedUid = rosterData?.linkedUid ?? null;
    const isVerified = Boolean(linkedUid);
    const semesterFaculty = rosterData?.semesterFaculties?.[semesterId];
    const isLegacyFall = semesterId === DEFAULT_SEMESTER_ID && (!rosterData?.semesterId || rosterData.semesterId === DEFAULT_SEMESTER_ID);
    const isDirectRosterSem = rosterData?.semesterId === semesterId;
    const rosterFacultyId = semesterFaculty?.facultyId || (isLegacyFall || isDirectRosterSem ? rosterData?.facultyId : "") || "";
    const rosterFacultyName = semesterFaculty?.facultyName || (isLegacyFall || isDirectRosterSem ? rosterData?.facultyName : "") || "";
    const rosterStudentName = rosterData?.studentName || "";
    const isEnrolledInSelectedSemester = isStudentInSemesterRoster(rosterData, semesterId);
    const matchedSemObj = semesters.find((s) => s.semesterId === semesterId);
    const summaryDoc = isEnrolledInSelectedSemester ? await getOrMaterializeStudentSummary({
      registrationNumber: targetRegNo,
      email: targetEmail,
      semesterId,
      policy,
      isVerified,
      linkedUid,
      studentName: rosterStudentName,
      facultyId: rosterFacultyId || void 0,
      facultyName: rosterFacultyName || void 0
    }) : {
      summaryId: `${semesterId}_${targetRegNo}`,
      registrationNumber: targetRegNo,
      studentName: rosterStudentName,
      email: targetEmail,
      facultyId: "",
      facultyName: "",
      semesterId,
      semesterName: matchedSemObj?.semesterName ?? semesterId,
      isActive: false,
      isVerified: false,
      linkedUid: null,
      eventsAttended: 0,
      totalCreditHours: 0,
      eligibleEventCount: liveEligibleEventCount,
      attendancePercentage: 0,
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
    const computed = computePercentageFromCounters({
      eventsAttended: summaryDoc.eventsAttended,
      eligibleEventCount: summaryDoc.eligibleEventCount,
      totalCreditHours: summaryDoc.totalCreditHours,
      policy
    });
    const summary = {
      registrationNumber: targetRegNo,
      studentName: rosterStudentName || summaryDoc.studentName || "",
      email: summaryDoc.email || targetEmail,
      facultyId: rosterFacultyId || summaryDoc.facultyId || "",
      facultyName: rosterFacultyName || summaryDoc.facultyName || "",
      semesterId: summaryDoc.semesterId,
      semester: summaryDoc.semesterName,
      totalEventsConducted: Math.max(liveEligibleEventCount, summaryDoc.eligibleEventCount),
      eventsAttended: summaryDoc.eventsAttended,
      totalCreditHoursEarned: summaryDoc.totalCreditHours,
      totalCreditHoursConducted: Math.max(totalCreditHoursConducted, summaryDoc.totalCreditHours),
      attendancePercentage: computed.attendancePercentage,
      numerator: computed.numerator,
      denominator: computed.denominator,
      calculationMode: policy.calculationMode,
      policyExplanation: computed.policyExplanation,
      minimumAttendancePercent: policy.minimumAttendancePercent,
      lastUpdated: summaryDoc.lastUpdated
    };
    return jsonResponse(200, {
      summary,
      studentProfile: {
        registrationNumber: targetRegNo,
        studentName: rosterStudentName || summaryDoc.studentName || "",
        programme: rosterData?.programme || "",
        department: rosterData?.department || "",
        academicYear: rosterData?.academicYear || "",
        facultyName: rosterFacultyName || summaryDoc.facultyName || ""
      },
      policy,
      semesters
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/get-upload-status.ts
var handler11 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    await authenticateRequest(event, { requireAdmin: true });
    const uploadId = event.queryStringParameters?.uploadId?.trim();
    const semesterId = event.queryStringParameters?.semesterId?.trim().toLowerCase();
    const db = getAdminDb();
    if (!uploadId) {
      let uploadsQuery = db.collection("attendanceUploads");
      if (semesterId && semesterId !== "all") {
        uploadsQuery = uploadsQuery.where("semesterId", "==", semesterId);
      }
      const recentSnap = await uploadsQuery.orderBy("timestamp", "desc").limit(250).get();
      const uploads = recentSnap.docs.map((doc) => ({
        ...doc.data(),
        uploadId: doc.id
      }));
      return jsonResponse(200, { uploads });
    }
    const uploadRef = db.collection("attendanceUploads").doc(uploadId);
    const [uploadSnap, failedBatchesSnap] = await Promise.all([
      uploadRef.get(),
      uploadRef.collection("batches").where("status", "==", "failed").get()
    ]);
    if (!uploadSnap.exists) {
      throw new HttpError(404, "Upload job not found.", "UPLOAD_NOT_FOUND");
    }
    const uploadJob = {
      ...uploadSnap.data(),
      uploadId: uploadSnap.id
    };
    const failedBatchDetails = failedBatchesSnap.docs.map((doc) => {
      const b = doc.data();
      return {
        batchIndex: b.batchIndex,
        count: b.registrationNumbers.length,
        attempts: b.attempts,
        lastError: b.lastError ?? "Unknown batch error"
      };
    });
    return jsonResponse(200, {
      uploadJob,
      failedBatchDetails
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/import-student-roster.ts
import { FieldValue } from "firebase-admin/firestore";

// netlify/functions/lib/faculties.ts
var SAFE_BATCH_WRITE_LIMIT2 = 400;
function buildFacultyId(input, slotNumber, semesterId = DEFAULT_SEMESTER_ID) {
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const trimmed = input.trim().toLowerCase();
  if (/^faculty_[a-z0-9_]+$/.test(trimmed) || cleanSem !== DEFAULT_SEMESTER_ID && trimmed.startsWith(`${cleanSem}_faculty_`)) {
    return trimmed;
  }
  if (slotNumber && Number.isInteger(slotNumber) && slotNumber >= 1) {
    return cleanSem === DEFAULT_SEMESTER_ID ? `faculty_${slotNumber}` : `${cleanSem}_faculty_${slotNumber}`;
  }
  const slug = trimmed.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36);
  const base = slug ? `faculty_${slug}` : `faculty_${Date.now()}`;
  return cleanSem === DEFAULT_SEMESTER_ID ? base : `${cleanSem}_${base}`;
}
async function ensureFacultiesForSemester(semesterId = DEFAULT_SEMESTER_ID, desiredCount) {
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const db = getAdminDb();
  const snap = await db.collection("faculties").get();
  const matching = [];
  const legacyFallIdsToTag = [];
  snap.docs.forEach((doc) => {
    const data = doc.data();
    const docSem = (data.semesterId || "").trim().toLowerCase();
    if (cleanSem === DEFAULT_SEMESTER_ID) {
      if (!docSem || docSem === DEFAULT_SEMESTER_ID) {
        matching.push({
          ...data,
          facultyId: doc.id,
          semesterId: DEFAULT_SEMESTER_ID
        });
        if (!docSem) legacyFallIdsToTag.push(doc.id);
      }
    } else if (docSem === cleanSem) {
      matching.push({
        ...data,
        facultyId: doc.id,
        semesterId: cleanSem
      });
    }
  });
  if (legacyFallIdsToTag.length > 0) {
    const tagBatch = db.batch();
    legacyFallIdsToTag.forEach((id) => {
      tagBatch.set(
        db.collection("faculties").doc(id),
        { semesterId: DEFAULT_SEMESTER_ID },
        { merge: true }
      );
    });
    await tagBatch.commit();
  }
  if (matching.length === 0 && cleanSem === DEFAULT_SEMESTER_ID) {
    const countToCreate = desiredCount && desiredCount >= 1 ? desiredCount : DEFAULT_FACULTIES.length;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const batch = db.batch();
    for (let slot = 1; slot <= countToCreate; slot += 1) {
      const fac = {
        facultyId: `faculty_${slot}`,
        semesterId: DEFAULT_SEMESTER_ID,
        slotNumber: slot,
        facultyName: `Faculty ${slot}`,
        position: "",
        unitName: "",
        email: "",
        department: "",
        studentCount: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now
      };
      batch.set(db.collection("faculties").doc(fac.facultyId), fac);
      matching.push(fac);
    }
    await batch.commit();
  } else if (desiredCount && desiredCount > matching.length) {
    const existingSlots = new Set(matching.map((f) => f.slotNumber));
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const batch = db.batch();
    let createdAny = false;
    for (let slot = 1; slot <= desiredCount; slot += 1) {
      if (existingSlots.has(slot)) continue;
      const facultyId = buildFacultyId(`Faculty ${slot}`, slot, cleanSem);
      const fac = {
        facultyId,
        semesterId: cleanSem,
        slotNumber: slot,
        facultyName: `Faculty ${slot}`,
        position: "",
        unitName: "",
        email: "",
        department: "",
        studentCount: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now
      };
      batch.set(db.collection("faculties").doc(facultyId), fac);
      matching.push(fac);
      createdAny = true;
    }
    if (createdAny) {
      await batch.commit();
    }
  }
  matching.sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));
  return matching;
}
async function listFacultiesWithCounts(semesterId = DEFAULT_SEMESTER_ID) {
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const db = getAdminDb();
  const semSnap = await db.collection("semesters").doc(cleanSem).get();
  const configuredCount = semSnap.exists ? Number(semSnap.get("facultyCount") ?? 0) || void 0 : void 0;
  const faculties = await ensureFacultiesForSemester(cleanSem, configuredCount);
  if (cleanSem === DEFAULT_SEMESTER_ID) {
    const counts = await Promise.all(
      faculties.map(async (fac) => {
        const countSnap = await db.collection("studentRoster").where("facultyId", "==", fac.facultyId).count().get();
        return countSnap.data().count;
      })
    );
    return faculties.map((fac, idx) => ({
      ...fac,
      studentCount: counts[idx] ?? 0
    }));
  }
  const [byArraySnap, byDirectSnap] = await Promise.all([
    db.collection("studentRoster").where("semesterIds", "array-contains", cleanSem).select("isActive", "semesterId", "facultyId", "semesterFaculties").get(),
    db.collection("studentRoster").where("semesterId", "==", cleanSem).select("isActive", "semesterId", "facultyId", "semesterFaculties").get()
  ]);
  const seenRegNos = /* @__PURE__ */ new Set();
  const countByFacultyId = /* @__PURE__ */ new Map();
  for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
    if (seenRegNos.has(doc.id)) continue;
    if (doc.get("isActive") === false) continue;
    seenRegNos.add(doc.id);
    const semFacs = doc.get("semesterFaculties");
    const assignedFacId = semFacs?.[cleanSem]?.facultyId || (doc.get("semesterId") === cleanSem ? doc.get("facultyId") : "") || "";
    if (assignedFacId) {
      countByFacultyId.set(assignedFacId, (countByFacultyId.get(assignedFacId) ?? 0) + 1);
    }
  }
  return faculties.map((fac) => ({
    ...fac,
    studentCount: countByFacultyId.get(fac.facultyId) ?? 0
  }));
}
async function getFacultyLookup(semesterId) {
  const all = await ensureFacultiesForSemester(semesterId || DEFAULT_SEMESTER_ID);
  const byId = /* @__PURE__ */ new Map();
  const byNameLower = /* @__PURE__ */ new Map();
  for (const fac of all) {
    byId.set(fac.facultyId, fac);
    byNameLower.set(fac.facultyName.trim().toLowerCase(), fac);
    if (fac.unitName) {
      byNameLower.set(fac.unitName.trim().toLowerCase(), fac);
    }
    byNameLower.set(`faculty ${fac.slotNumber}`, fac);
    byNameLower.set(String(fac.slotNumber), fac);
  }
  return { byId, byNameLower, all };
}
async function getFacultyCountsBySemester() {
  const db = getAdminDb();
  const snap = await db.collection("faculties").select("semesterId").get();
  const counts = /* @__PURE__ */ new Map();
  snap.docs.forEach((doc) => {
    const semId = (doc.get("semesterId") || DEFAULT_SEMESTER_ID).trim().toLowerCase();
    counts.set(semId, (counts.get(semId) ?? 0) + 1);
  });
  return counts;
}
async function getFacultyById(facultyId) {
  if (!facultyId) return null;
  const db = getAdminDb();
  const snap = await db.collection("faculties").doc(facultyId).get();
  if (!snap.exists) return null;
  const data = snap.data();
  return {
    ...data,
    facultyId: snap.id,
    semesterId: data.semesterId || DEFAULT_SEMESTER_ID
  };
}
async function syncFacultyNameToStudents(params) {
  const db = getAdminDb();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const semId = (params.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const [rosterSnap, summariesSnap] = await Promise.all([
    db.collection("studentRoster").where("facultyId", "==", params.facultyId).get(),
    db.collection("studentSummaries").where("facultyId", "==", params.facultyId).get()
  ]);
  const linkedUids = [];
  rosterSnap.docs.forEach((doc) => {
    const uid = doc.get("linkedUid");
    if (uid) linkedUids.push(uid);
  });
  for (const chunk of chunkArray(rosterSnap.docs, SAFE_BATCH_WRITE_LIMIT2)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.set(
        doc.ref,
        {
          facultyName: params.facultyName,
          semesterFaculties: {
            [semId]: {
              facultyId: params.facultyId,
              facultyName: params.facultyName
            }
          },
          updatedAt: now
        },
        { merge: true }
      );
    });
    await batch.commit();
  }
  for (const chunk of chunkArray(summariesSnap.docs, SAFE_BATCH_WRITE_LIMIT2)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.update(doc.ref, {
        facultyName: params.facultyName,
        lastUpdated: now
      });
    });
    await batch.commit();
  }
  for (const chunk of chunkArray(linkedUids, SAFE_BATCH_WRITE_LIMIT2)) {
    const batch = db.batch();
    chunk.forEach((uid) => {
      batch.set(
        db.collection("users").doc(uid),
        {
          facultyId: params.facultyId,
          facultyName: params.facultyName,
          updatedAt: now
        },
        { merge: true }
      );
    });
    await batch.commit();
  }
  return Math.max(rosterSnap.size, summariesSnap.size);
}

// netlify/functions/import-student-roster.ts
var MAX_ROSTER_IMPORT = 15e3;
var BATCH_LIMIT = 400;
function belongsToFallRoster(entry) {
  if (!entry.semesterId || entry.semesterId === DEFAULT_SEMESTER_ID) {
    return true;
  }
  if (entry.semesterFaculties?.[DEFAULT_SEMESTER_ID]) {
    return true;
  }
  if (Array.isArray(entry.semesterIds) && entry.semesterIds.includes(DEFAULT_SEMESTER_ID)) {
    return true;
  }
  return false;
}
var handler12 = async (event) => {
  try {
    requireMethod(event, ["GET", "POST"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === "GET" ? "view_students" : "import_roster"
    });
    const db = getAdminDb();
    if (event.httpMethod === "GET") {
      const policy2 = await getAttendancePolicy();
      const semesterId = (event.queryStringParameters?.semesterId ?? "").trim().toLowerCase() || policy2.activeSemesterId || DEFAULT_SEMESTER_ID;
      const search = (event.queryStringParameters?.search ?? "").trim();
      const facultyId = (event.queryStringParameters?.facultyId ?? "").trim().toLowerCase();
      const pageSize = Math.min(
        50,
        Math.max(10, Number(event.queryStringParameters?.pageSize ?? "25") || 25)
      );
      const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
      const isEmailSearch = search.includes("@");
      const [historySnap, faculties] = await Promise.all([
        db.collection("auditLogs").where("action", "==", "ROSTER_IMPORTED").orderBy("timestamp", "desc").limit(30).get(),
        listFacultiesWithCounts(semesterId)
      ]);
      const importHistory = historySnap.docs.map((doc) => ({
        ...doc.data(),
        logId: doc.id
      })).filter(
        (log) => log.semesterId ? log.semesterId.trim().toLowerCase() === semesterId : semesterId === DEFAULT_SEMESTER_ID
      ).slice(0, 15);
      if (semesterId === DEFAULT_SEMESTER_ID) {
        let rosterQuery = db.collection("studentRoster");
        if (facultyId && facultyId !== "all") {
          rosterQuery = rosterQuery.where("facultyId", "==", facultyId);
        }
        if (search) {
          if (isEmailSearch) {
            const lower = search.toLowerCase();
            rosterQuery = rosterQuery.where("email", ">=", lower).where("email", "<=", `${lower}\uF8FF`).orderBy("email", "asc");
          } else {
            const upper = normalizeRegistrationNumber(search);
            rosterQuery = rosterQuery.where("registrationNumber", ">=", upper).where("registrationNumber", "<=", `${upper}\uF8FF`).orderBy("registrationNumber", "asc");
          }
        } else {
          rosterQuery = rosterQuery.orderBy("registrationNumber", "asc");
        }
        const countSnap = await rosterQuery.count().get();
        let totalCount2 = countSnap.data().count;
        if ((!facultyId || facultyId === "all") && !search) {
          try {
            const otherSemSnap = await db.collection("studentRoster").where("semesterId", "!=", DEFAULT_SEMESTER_ID).count().get();
            totalCount2 = Math.max(0, totalCount2 - otherSemSnap.data().count);
          } catch {
          }
        }
        if (cursorValues && cursorValues.length === 1) {
          rosterQuery = rosterQuery.startAfter(cursorValues[0]);
        }
        const rosterSnap = await rosterQuery.limit(pageSize + 1).get();
        const hasMore2 = rosterSnap.docs.length > pageSize;
        const pageDocs = hasMore2 ? rosterSnap.docs.slice(0, pageSize) : rosterSnap.docs;
        const roster2 = pageDocs.map((doc) => {
          const data = doc.data();
          const fallFac = data.semesterFaculties?.[DEFAULT_SEMESTER_ID];
          return {
            ...data,
            registrationNumber: doc.id,
            facultyId: fallFac?.facultyId ?? data.facultyId ?? "",
            facultyName: fallFac?.facultyName ?? data.facultyName ?? ""
          };
        }).filter((entry) => belongsToFallRoster(entry));
        const lastDoc = pageDocs[pageDocs.length - 1];
        const lastRaw = lastDoc ? lastDoc.data() : null;
        const nextCursor2 = hasMore2 && lastDoc ? encodeCursor([isEmailSearch ? lastRaw?.email ?? "" : lastDoc.id]) : null;
        return jsonResponse(200, {
          roster: roster2,
          faculties,
          semesterId,
          totalCount: totalCount2,
          pageSize,
          nextCursor: nextCursor2,
          hasMore: hasMore2,
          importHistory
        });
      }
      const [byArraySnap, byDirectSnap] = await Promise.all([
        db.collection("studentRoster").where("semesterIds", "array-contains", semesterId).get(),
        db.collection("studentRoster").where("semesterId", "==", semesterId).get()
      ]);
      const mergedByReg = /* @__PURE__ */ new Map();
      for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
        const data = doc.data();
        if (!isStudentInSemesterRoster(data, semesterId)) continue;
        const semFac = data.semesterFaculties?.[semesterId];
        mergedByReg.set(doc.id, {
          ...data,
          registrationNumber: doc.id,
          semesterId,
          facultyId: semFac?.facultyId ?? (data.semesterId === semesterId ? data.facultyId : "") ?? "",
          facultyName: semFac?.facultyName ?? (data.semesterId === semesterId ? data.facultyName : "") ?? ""
        });
      }
      let filtered = Array.from(mergedByReg.values());
      if (facultyId && facultyId !== "all") {
        filtered = filtered.filter((s) => s.facultyId === facultyId);
      }
      if (search) {
        if (isEmailSearch) {
          const lower = search.toLowerCase();
          filtered = filtered.filter((s) => (s.email || "").toLowerCase().startsWith(lower));
        } else {
          const upper = normalizeRegistrationNumber(search);
          filtered = filtered.filter((s) => s.registrationNumber.startsWith(upper));
        }
      }
      filtered.sort(
        (a, b) => isEmailSearch ? (a.email || "").localeCompare(b.email || "") : a.registrationNumber.localeCompare(b.registrationNumber)
      );
      const offset = cursorValues && typeof cursorValues[0] === "number" && cursorValues[0] >= 0 ? cursorValues[0] : 0;
      const totalCount = filtered.length;
      const roster = filtered.slice(offset, offset + pageSize);
      const hasMore = offset + pageSize < totalCount;
      const nextCursor = hasMore ? encodeCursor([offset + pageSize]) : null;
      return jsonResponse(200, {
        roster,
        faculties,
        semesterId,
        totalCount,
        pageSize,
        nextCursor,
        hasMore,
        importHistory
      });
    }
    const body = parseJsonBody(event);
    if (body.action === "unlink") {
      const regNo = normalizeRegistrationNumber(body.registrationNumber ?? "");
      if (!regNo) {
        throw new HttpError(400, "Registration number is required to unlink.", "MISSING_REG_NO");
      }
      const rosterRef = db.collection("studentRoster").doc(regNo);
      const rosterSnap = await rosterRef.get();
      if (!rosterSnap.exists) {
        throw new HttpError(404, "Roster entry not found.", "NOT_FOUND");
      }
      const rosterData = rosterSnap.data();
      const linkedUid = rosterData.linkedUid;
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      await db.runTransaction(async (tx) => {
        tx.set(rosterRef, { linkedUid: null, updatedAt: now2 }, { merge: true });
        if (linkedUid) {
          const userRef = db.collection("users").doc(linkedUid);
          tx.set(
            userRef,
            {
              registrationNumber: null,
              isVerified: false,
              updatedAt: now2
            },
            { merge: true }
          );
        }
      });
      await Promise.all([
        syncVerificationToStudentSummaries({
          registrationNumber: regNo,
          isVerified: false,
          linkedUid: null
        }),
        invalidateDashboardCache(),
        recordAuditLog({
          action: "STUDENT_UNLINKED",
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          description: `Unlinked Google account (${linkedUid ?? "none"}) from registration number ${regNo}.`,
          affectedRecords: 1
        })
      ]);
      return jsonResponse(200, {
        unlinked: true,
        registrationNumber: regNo,
        message: `Unlinked account from ${regNo}. The student will be prompted to re-verify on next login.`
      });
    }
    if (body.action === "update_faculty") {
      const regNo = normalizeRegistrationNumber(body.registrationNumber ?? "");
      if (!regNo) {
        throw new HttpError(400, "Registration number is required.", "MISSING_REG_NO");
      }
      const policy2 = await getAttendancePolicy();
      const facultyId = (body.facultyId ?? "").trim().toLowerCase();
      let facultyName = "";
      let targetSemesterId2 = (body.semesterId ?? "").trim().toLowerCase() || policy2.activeSemesterId || DEFAULT_SEMESTER_ID;
      if (facultyId) {
        const fac = await getFacultyById(facultyId);
        if (!fac) {
          throw new HttpError(404, "Selected NSS faculty was not found.", "FACULTY_NOT_FOUND");
        }
        facultyName = fac.facultyName;
        if (!body.semesterId && fac.semesterId) {
          targetSemesterId2 = fac.semesterId;
        }
      }
      const rosterRef = db.collection("studentRoster").doc(regNo);
      const rosterSnap = await rosterRef.get();
      if (!rosterSnap.exists) {
        throw new HttpError(404, "Student not found in roster.", "NOT_FOUND");
      }
      const existing = rosterSnap.data();
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      const nextSemesterFaculties = {
        ...existing.semesterFaculties ?? {}
      };
      if (existing.facultyId && (!existing.semesterId || existing.semesterId === DEFAULT_SEMESTER_ID) && !nextSemesterFaculties[DEFAULT_SEMESTER_ID]) {
        nextSemesterFaculties[DEFAULT_SEMESTER_ID] = {
          facultyId: existing.facultyId,
          facultyName: existing.facultyName || ""
        };
      }
      nextSemesterFaculties[targetSemesterId2] = {
        facultyId: facultyId || "",
        facultyName
      };
      const updateTopLevel = targetSemesterId2 === DEFAULT_SEMESTER_ID || !existing.facultyId || existing.semesterId === targetSemesterId2;
      await rosterRef.set(
        {
          ...updateTopLevel ? { facultyId: facultyId || "", facultyName } : {},
          semesterFaculties: nextSemesterFaculties,
          updatedAt: now2
        },
        { merge: true }
      );
      if (existing.linkedUid && targetSemesterId2 === policy2.activeSemesterId) {
        await db.collection("users").doc(existing.linkedUid).set(
          {
            facultyId: facultyId || null,
            facultyName,
            updatedAt: now2
          },
          { merge: true }
        );
      }
      const summaryDocRef = db.collection("studentSummaries").doc(buildStudentSummaryDocId(targetSemesterId2, regNo));
      const summarySnap = await summaryDocRef.get();
      if (summarySnap.exists) {
        await summaryDocRef.update({
          facultyId: facultyId || "",
          facultyName,
          lastUpdated: now2
        });
      }
      await recordAuditLog({
        action: "FACULTY_UPDATED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        semesterId: targetSemesterId2,
        description: `Assigned student ${regNo} to NSS Faculty: ${facultyName || "Unassigned"} (${targetSemesterId2}).`,
        affectedRecords: 1
      });
      return jsonResponse(200, {
        updated: true,
        registrationNumber: regNo,
        facultyId,
        facultyName,
        message: `Updated faculty assignment for ${regNo} to ${facultyName || "Unassigned"}.`
      });
    }
    if (body.action === "remove") {
      const rawList = [
        ...body.registrationNumber ? [body.registrationNumber] : [],
        ...Array.isArray(body.registrationNumbers) ? body.registrationNumbers : []
      ];
      const regNos = Array.from(
        new Set(rawList.map((r) => normalizeRegistrationNumber(String(r ?? ""))).filter(Boolean))
      );
      if (regNos.length === 0) {
        throw new HttpError(
          400,
          "At least one registration number is required to remove.",
          "MISSING_REG_NO"
        );
      }
      if (regNos.length > 500) {
        throw new HttpError(
          400,
          "You can remove up to 500 students in a single operation.",
          "TOO_MANY_REMOVALS"
        );
      }
      const policy2 = await getAttendancePolicy();
      const targetSemesterId2 = (body.semesterId ?? "").trim().toLowerCase() || policy2.activeSemesterId || DEFAULT_SEMESTER_ID;
      const removeAttendance = body.removeAttendance === true;
      const existingMap = await fetchDocsInChunks("studentRoster", regNos);
      const foundRegNos = regNos.filter((r) => existingMap.has(r));
      if (foundRegNos.length === 0) {
        throw new HttpError(404, "No matching students were found in the roster.", "NOT_FOUND");
      }
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      const otherSemesterMap = /* @__PURE__ */ new Map();
      foundRegNos.forEach((regNo) => {
        const entry = existingMap.get(regNo);
        const others = /* @__PURE__ */ new Set();
        if (entry?.semesterFaculties) {
          Object.keys(entry.semesterFaculties).forEach((s) => {
            if (s !== targetSemesterId2) others.add(s);
          });
        }
        if (Array.isArray(entry?.semesterIds)) {
          entry.semesterIds.forEach((s) => {
            if (s !== targetSemesterId2) others.add(s);
          });
        }
        if (targetSemesterId2 !== DEFAULT_SEMESTER_ID && entry && (!entry.semesterId || entry.semesterId === DEFAULT_SEMESTER_ID)) {
          others.add(DEFAULT_SEMESTER_ID);
        }
        otherSemesterMap.set(regNo, others);
      });
      let removedSummaries = 0;
      for (const regNoChunk of chunkArray(foundRegNos, 30)) {
        const sumSnap = await db.collection("studentSummaries").where("registrationNumber", "in", regNoChunk).get();
        const targetDocs = [];
        sumSnap.docs.forEach((doc) => {
          const s = doc.data();
          if (s.semesterId === targetSemesterId2) {
            targetDocs.push(doc);
          } else if (s.semesterId) {
            otherSemesterMap.get(s.registrationNumber)?.add(s.semesterId);
          }
        });
        for (const docChunk of chunkArray(targetDocs, BATCH_LIMIT)) {
          const batch = db.batch();
          docChunk.forEach((doc) => {
            batch.delete(doc.ref);
            removedSummaries += 1;
          });
          await batch.commit();
        }
      }
      const linkedUidsUnlinked = [];
      for (const chunk of chunkArray(foundRegNos, Math.floor(BATCH_LIMIT / 2))) {
        const batch = db.batch();
        for (const regNo of chunk) {
          const entry = existingMap.get(regNo);
          const otherSems = Array.from(otherSemesterMap.get(regNo) ?? []);
          const rosterRef = db.collection("studentRoster").doc(regNo);
          if (otherSems.length === 0) {
            batch.delete(rosterRef);
            if (entry?.linkedUid) {
              linkedUidsUnlinked.push(entry.linkedUid);
              batch.set(
                db.collection("users").doc(entry.linkedUid),
                {
                  registrationNumber: null,
                  facultyId: null,
                  facultyName: "",
                  isVerified: false,
                  updatedAt: now2
                },
                { merge: true }
              );
            }
          } else {
            const fallbackSem = otherSems.includes(DEFAULT_SEMESTER_ID) ? DEFAULT_SEMESTER_ID : otherSems[0];
            const fallbackFac = entry?.semesterFaculties?.[fallbackSem];
            const nextFacMap = { ...entry?.semesterFaculties ?? {} };
            delete nextFacMap[targetSemesterId2];
            batch.set(
              rosterRef,
              {
                semesterId: fallbackSem,
                semesterIds: otherSems,
                semesterFaculties: nextFacMap,
                ...targetSemesterId2 === DEFAULT_SEMESTER_ID && fallbackFac ? { facultyId: fallbackFac.facultyId, facultyName: fallbackFac.facultyName } : {},
                updatedAt: now2
              },
              { merge: true }
            );
          }
        }
        await batch.commit();
      }
      let removedAttendanceCount = 0;
      if (removeAttendance) {
        const eventAdjustments = /* @__PURE__ */ new Map();
        for (const regNoChunk of chunkArray(foundRegNos, 30)) {
          const attSnap = await db.collection("attendance").where("registrationNumber", "in", regNoChunk).get();
          const semAttDocs = attSnap.docs.filter((doc) => {
            const rec = doc.data();
            return !rec.semesterId || rec.semesterId === targetSemesterId2;
          });
          for (const docChunk of chunkArray(semAttDocs, BATCH_LIMIT)) {
            const batch = db.batch();
            docChunk.forEach((doc) => {
              const rec = doc.data();
              const prev = eventAdjustments.get(rec.eventId) ?? { count: 0, hours: 0 };
              prev.count += 1;
              prev.hours += Number(rec.creditHoursSnapshot) || 0;
              eventAdjustments.set(rec.eventId, prev);
              batch.delete(doc.ref);
              removedAttendanceCount += 1;
            });
            await batch.commit();
          }
        }
        if (eventAdjustments.size > 0) {
          for (const entriesChunk of chunkArray(
            Array.from(eventAdjustments.entries()),
            BATCH_LIMIT
          )) {
            const batch = db.batch();
            for (const [eventId, delta] of entriesChunk) {
              batch.set(
                db.collection("events").doc(eventId),
                {
                  attendanceCount: FieldValue.increment(-delta.count),
                  totalHoursDistributed: FieldValue.increment(-Math.round(delta.hours * 100) / 100),
                  updatedAt: now2
                },
                { merge: true }
              );
            }
            await batch.commit();
          }
        }
      }
      await Promise.all([
        invalidateDashboardCache(targetSemesterId2),
        recordAuditLog({
          action: "STUDENT_REMOVED",
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          semesterId: targetSemesterId2,
          description: `Removed ${foundRegNos.length} ${foundRegNos.length === 1 ? `student (${foundRegNos[0]})` : "students"} from ${targetSemesterId2} roster${removeAttendance ? ` along with ${removedAttendanceCount} attendance entries` : ""}.`,
          affectedRecords: foundRegNos.length
        })
      ]);
      return jsonResponse(200, {
        removed: true,
        removedCount: foundRegNos.length,
        removedSummaries,
        removedAttendanceCount,
        unlinkedAccounts: linkedUidsUnlinked.length,
        registrationNumbers: foundRegNos,
        message: foundRegNos.length === 1 ? `Removed student ${foundRegNos[0]} from the roster.` : `Removed ${foundRegNos.length} students from the roster.`
      });
    }
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    const dryRun = body.dryRun === true;
    const allowOverwriteLinked = body.allowOverwriteLinked === true;
    const defaultFacultyIdParam = (body.facultyId ?? "").trim().toLowerCase();
    if (rawEntries.length === 0) {
      throw new HttpError(400, "No student roster entries were provided.", "EMPTY_ROSTER");
    }
    if (rawEntries.length > MAX_ROSTER_IMPORT) {
      throw new HttpError(
        400,
        `Cannot import more than ${MAX_ROSTER_IMPORT.toLocaleString()} roster rows at once.`,
        "TOO_MANY_ROWS"
      );
    }
    const policy = await getAttendancePolicy();
    const targetSemesterId = (body.semesterId ?? "").trim().toLowerCase() || policy.activeSemesterId || DEFAULT_SEMESTER_ID;
    const targetSemester = await getSemesterById(targetSemesterId);
    const facultyLookup = await getFacultyLookup(targetSemesterId);
    const defaultFaculty = defaultFacultyIdParam ? facultyLookup.byId.get(defaultFacultyIdParam) ?? null : null;
    if (defaultFacultyIdParam && !defaultFaculty) {
      throw new HttpError(
        400,
        "Selected NSS faculty was not found in this semester.",
        "FACULTY_NOT_FOUND"
      );
    }
    const seenRegNos = /* @__PURE__ */ new Set();
    const seenEmails = /* @__PURE__ */ new Set();
    const rejected = [];
    const candidates = [];
    rawEntries.forEach((row, idx) => {
      const rowNumber = idx + 1;
      const regNo = normalizeRegistrationNumber(String(row.registrationNumber ?? ""));
      const studentName = String(row.studentName ?? "").trim();
      const programme = String(row.programme ?? "").trim();
      const email = normalizeEmail(String(row.email ?? ""));
      const department = String(row.department ?? "").trim();
      const academicYear = String(row.academicYear ?? "").trim();
      const rowFacIdRaw = String(row.facultyId ?? "").trim().toLowerCase();
      const rowFacNameRaw = String(row.facultyName ?? "").trim();
      const matchedFac = (rowFacIdRaw ? facultyLookup.byId.get(rowFacIdRaw) : void 0) ?? (rowFacNameRaw ? facultyLookup.byNameLower.get(rowFacNameRaw.toLowerCase()) : void 0) ?? defaultFaculty;
      const resolvedFacultyId = matchedFac?.facultyId ?? "";
      const resolvedFacultyName = matchedFac?.facultyName ?? rowFacNameRaw;
      if (!isValidVitRegistrationNumber(regNo)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo || "(empty)",
          email,
          reason: "INVALID_REG_NO",
          message: "Invalid registration number format (expected e.g. 23MID0283)."
        });
        return;
      }
      if (email && !isValidVitStudentEmail(email)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email,
          reason: "INVALID_EMAIL_DOMAIN",
          message: "If provided, email must be a valid institutional address."
        });
        return;
      }
      if (seenRegNos.has(regNo)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email,
          reason: "DUPLICATE_REG_NO",
          message: "Duplicate registration number in this upload."
        });
        return;
      }
      if (email && seenEmails.has(email)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email,
          reason: "DUPLICATE_EMAIL",
          message: "Duplicate institutional email address in this upload."
        });
        return;
      }
      seenRegNos.add(regNo);
      if (email) seenEmails.add(email);
      candidates.push({
        rowNumber,
        registrationNumber: regNo,
        studentName,
        programme,
        email,
        facultyId: resolvedFacultyId,
        facultyName: resolvedFacultyName,
        department,
        academicYear
      });
    });
    const existingByRegNo = await fetchDocsInChunks(
      "studentRoster",
      candidates.map((c) => c.registrationNumber)
    );
    const existingRegByEmail = /* @__PURE__ */ new Map();
    if (candidates.some((c) => Boolean(c.email))) {
      const existingEmailSnap = await db.collection("studentRoster").select("email").get();
      existingEmailSnap.docs.forEach((doc) => {
        const email = doc.get("email");
        if (email) {
          existingRegByEmail.set(normalizeEmail(email), doc.id);
        }
      });
    }
    const validEntries = [];
    let newCount = 0;
    let updateCount = 0;
    let protectedLinkedCount = 0;
    for (const item of candidates) {
      if (item.email) {
        const existingOwnerOfEmail = existingRegByEmail.get(item.email);
        if (existingOwnerOfEmail && existingOwnerOfEmail !== item.registrationNumber) {
          rejected.push({
            rowNumber: item.rowNumber,
            registrationNumber: item.registrationNumber,
            email: item.email,
            reason: "DUPLICATE_EMAIL",
            message: `Email is already mapped to another registration number (${existingOwnerOfEmail}).`
          });
          continue;
        }
      }
      const existingEntry = existingByRegNo.get(item.registrationNumber);
      if (existingEntry) {
        const effectiveEmail = item.email || normalizeEmail(existingEntry.email || "");
        const isEmailChanging = Boolean(item.email) && Boolean(existingEntry.email) && normalizeEmail(existingEntry.email) !== item.email;
        if (existingEntry.linkedUid && isEmailChanging && !allowOverwriteLinked) {
          protectedLinkedCount += 1;
          rejected.push({
            rowNumber: item.rowNumber,
            registrationNumber: item.registrationNumber,
            email: item.email,
            reason: "ALREADY_LINKED_PROTECTED",
            message: "Already linked to a verified student Google account. Enable explicit overwrite approval to modify email."
          });
          continue;
        }
        updateCount += 1;
        const existingSemFac = existingEntry.semesterFaculties?.[targetSemesterId];
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existingEntry.studentName || "",
          programme: item.programme || existingEntry.programme || "",
          email: effectiveEmail,
          facultyId: item.facultyId || existingSemFac?.facultyId || (targetSemesterId === DEFAULT_SEMESTER_ID ? existingEntry.facultyId : "") || "",
          facultyName: item.facultyName || existingSemFac?.facultyName || (targetSemesterId === DEFAULT_SEMESTER_ID ? existingEntry.facultyName : "") || "",
          department: item.department || existingEntry.department || "",
          academicYear: item.academicYear || existingEntry.academicYear || "",
          action: "update"
        });
      } else {
        newCount += 1;
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName,
          programme: item.programme,
          email: item.email,
          facultyId: item.facultyId,
          facultyName: item.facultyName,
          department: item.department,
          academicYear: item.academicYear,
          action: "create"
        });
      }
    }
    const preview = {
      totalSubmitted: rawEntries.length,
      validCount: validEntries.length,
      newCount,
      updateCount,
      protectedLinkedCount,
      rejectedCount: rejected.length,
      rejected: rejected.slice(0, 500),
      validEntries: validEntries.map((v) => ({
        registrationNumber: v.registrationNumber,
        email: v.email,
        action: v.action
      }))
    };
    if (dryRun) {
      return jsonResponse(200, preview);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let importedCount = 0;
    const summarySyncList = [];
    for (const chunk of chunkArray(validEntries, Math.floor(BATCH_LIMIT / 2))) {
      const batch = db.batch();
      for (const item of chunk) {
        const existing = existingByRegNo.get(item.registrationNumber);
        const rosterRef = db.collection("studentRoster").doc(item.registrationNumber);
        const emailChangedOnLinked = Boolean(existing?.linkedUid) && Boolean(item.email) && Boolean(existing?.email) && normalizeEmail(existing?.email ?? "") !== item.email;
        const nextLinkedUid = emailChangedOnLinked ? null : existing?.linkedUid ?? null;
        const nextSemesterFaculties = {
          ...existing?.semesterFaculties ?? {}
        };
        if (existing && existing.facultyId && (!existing.semesterId || existing.semesterId === DEFAULT_SEMESTER_ID) && !nextSemesterFaculties[DEFAULT_SEMESTER_ID]) {
          nextSemesterFaculties[DEFAULT_SEMESTER_ID] = {
            facultyId: existing.facultyId,
            facultyName: existing.facultyName || ""
          };
        }
        if (item.facultyId || item.facultyName) {
          nextSemesterFaculties[targetSemesterId] = {
            facultyId: item.facultyId,
            facultyName: item.facultyName
          };
        }
        const semIdSet = new Set(existing?.semesterIds ?? []);
        if (existing) {
          semIdSet.add(existing.semesterId || DEFAULT_SEMESTER_ID);
        }
        semIdSet.add(targetSemesterId);
        const isFallOrBrandNew = targetSemesterId === DEFAULT_SEMESTER_ID || !existing;
        const topFacultyId = isFallOrBrandNew ? item.facultyId || existing?.facultyId || "" : existing?.facultyId || item.facultyId || "";
        const topFacultyName = isFallOrBrandNew ? item.facultyName || existing?.facultyName || "" : existing?.facultyName || item.facultyName || "";
        const topSemesterId = targetSemesterId === DEFAULT_SEMESTER_ID || existing && (!existing.semesterId || existing.semesterId === DEFAULT_SEMESTER_ID) ? DEFAULT_SEMESTER_ID : targetSemesterId;
        const docData = {
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existing?.studentName || "",
          programme: item.programme || existing?.programme || "",
          email: item.email || existing?.email || "",
          facultyId: topFacultyId,
          facultyName: topFacultyName,
          department: item.department || existing?.department || "",
          academicYear: item.academicYear || existing?.academicYear || "",
          semesterId: topSemesterId,
          semesterIds: Array.from(semIdSet),
          semesterFaculties: nextSemesterFaculties,
          isActive: true,
          linkedUid: nextLinkedUid,
          importedAt: existing?.importedAt ?? now,
          importedBy: authCtx.uid,
          updatedAt: now
        };
        batch.set(rosterRef, docData, { merge: true });
        if (emailChangedOnLinked && existing?.linkedUid) {
          batch.set(
            db.collection("users").doc(existing.linkedUid),
            {
              registrationNumber: null,
              facultyId: null,
              facultyName: "",
              isVerified: false,
              updatedAt: now
            },
            { merge: true }
          );
        } else if (nextLinkedUid) {
          batch.set(
            db.collection("users").doc(nextLinkedUid),
            {
              ...targetSemesterId === policy.activeSemesterId && item.facultyId ? { facultyId: item.facultyId } : {},
              ...targetSemesterId === policy.activeSemesterId && item.facultyName ? { facultyName: item.facultyName } : {},
              ...docData.studentName ? { displayName: docData.studentName } : {},
              ...docData.programme ? { programme: docData.programme } : {},
              ...docData.department ? { department: docData.department } : {},
              updatedAt: now
            },
            { merge: true }
          );
        }
        summarySyncList.push({
          registrationNumber: item.registrationNumber,
          studentName: docData.studentName,
          programme: docData.programme,
          email: docData.email,
          facultyId: item.facultyId,
          facultyName: item.facultyName,
          department: docData.department,
          academicYear: docData.academicYear,
          isVerified: Boolean(nextLinkedUid),
          linkedUid: nextLinkedUid
        });
        importedCount += 1;
      }
      await batch.commit();
    }
    if (summarySyncList.length > 0) {
      await ensureSummaryDocsForRosterBatch({
        entries: summarySyncList,
        semesterId: targetSemesterId,
        semesterName: targetSemester?.semesterName ?? targetSemesterId,
        eligibleEventCount: targetSemester?.eligibleEventCount ?? 0
      });
    }
    await invalidateDashboardCache(targetSemesterId);
    const facultyContextLabel = defaultFaculty ? ` for ${defaultFaculty.facultyName}` : "";
    const semesterLabel = targetSemester?.semesterName ?? targetSemesterId;
    await recordAuditLog({
      action: rawEntries.length === 1 && newCount === 1 ? "STUDENT_ADDED" : "ROSTER_IMPORTED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: targetSemesterId,
      description: `Imported student roster (${semesterLabel})${facultyContextLabel}: ${importedCount} applied (${newCount} new, ${updateCount} updated), ${rejected.length} rejected out of ${rawEntries.length} rows.`,
      affectedRecords: importedCount
    });
    const result = {
      ...preview,
      importedCount,
      message: `Saved ${importedCount} ${importedCount === 1 ? "student" : "students"}${facultyContextLabel} in ${semesterLabel}.`
    };
    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/list-events.ts
var handler13 = async (event) => {
  try {
    requireMethod(event, ["GET"]);
    const authCtx = await authenticateRequest(event);
    const db = getAdminDb();
    const statusParam = event.queryStringParameters?.status?.trim();
    const semesterIdParam = event.queryStringParameters?.semesterId?.trim().toLowerCase();
    let query = db.collection("events");
    if (semesterIdParam && semesterIdParam !== "all") {
      query = query.where("semesterId", "==", semesterIdParam);
    }
    if (!authCtx.isAdmin) {
      query = query.where("status", "in", ["Published", "Completed"]);
    } else if (statusParam && statusParam !== "ALL") {
      query = query.where("status", "==", statusParam);
    }
    const eventsSnap = await query.get();
    const events = eventsSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        eventId: data.eventId || doc.id,
        semesterId: data.semesterId || "fall_2026_27",
        attendanceCount: Number(data.attendanceCount ?? 0),
        totalHoursDistributed: Number(data.totalHoursDistributed ?? 0)
      };
    });
    events.sort((a, b) => {
      const dateCmp = (b.eventDate || "").localeCompare(a.eventDate || "");
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || "").localeCompare(a.createdAt || "");
    });
    return jsonResponse(200, { events });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/manage-faculties.ts
var handler14 = async (event) => {
  try {
    requireMethod(event, ["GET", "POST"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === "GET" ? "view_students" : "import_roster"
    });
    if (event.httpMethod === "GET") {
      const semesterId2 = event.queryStringParameters?.semesterId?.trim().toLowerCase() || DEFAULT_SEMESTER_ID;
      const faculties2 = await listFacultiesWithCounts(semesterId2);
      return jsonResponse(200, { faculties: faculties2, semesterId: semesterId2 });
    }
    const body = parseJsonBody(event);
    const semesterId = (body.semesterId ?? "").trim().toLowerCase() || DEFAULT_SEMESTER_ID;
    const facultyName = String(body.facultyName ?? "").trim();
    const position = String(body.position ?? "").trim();
    const unitName = String(body.unitName ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const department = String(body.department ?? "").trim();
    if (!facultyName || facultyName.length < 2 || facultyName.length > 120) {
      throw new HttpError(
        400,
        "Faculty name must be between 2 and 120 characters.",
        "INVALID_FACULTY_NAME"
      );
    }
    const existingList = await ensureFacultiesForSemester(semesterId);
    const db = getAdminDb();
    const maxSlot = existingList.reduce((m, f) => Math.max(m, f.slotNumber || 0), 0);
    const targetSlot = Number.isInteger(body.slotNumber) && Number(body.slotNumber) >= 1 ? Number(body.slotNumber) : maxSlot + 1;
    const facultyId = body.facultyId ? body.facultyId.trim().toLowerCase() : buildFacultyId(facultyName, targetSlot, semesterId);
    const docRef = db.collection("faculties").doc(facultyId);
    const existingSnap = await docRef.get();
    const existingData = existingSnap.exists ? existingSnap.data() : null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const resolvedSemId = existingData?.semesterId || semesterId;
    const record = {
      facultyId,
      semesterId: resolvedSemId,
      slotNumber: existingData?.slotNumber ?? targetSlot,
      facultyName,
      position,
      unitName: unitName || existingData?.unitName || "",
      email,
      department,
      isActive: true,
      createdAt: existingData?.createdAt ?? now,
      updatedAt: now,
      updatedBy: authCtx.uid
    };
    await docRef.set(record, { merge: true });
    if (!existingData) {
      const nextCount = existingList.length + 1;
      await db.collection("semesters").doc(resolvedSemId).set({ facultyCount: nextCount, updatedAt: now }, { merge: true });
    }
    let syncedStudents = 0;
    if (existingData && existingData.facultyName !== facultyName) {
      syncedStudents = await syncFacultyNameToStudents({
        facultyId,
        facultyName,
        semesterId: resolvedSemId
      });
    }
    await recordAuditLog({
      action: "FACULTY_UPDATED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: resolvedSemId,
      description: existingData ? `Updated NSS Faculty "${existingData.facultyName}" -> "${facultyName}" (${resolvedSemId}); synced ${syncedStudents} student records.` : `Created NSS Faculty "${facultyName}" (${resolvedSemId}).`,
      affectedRecords: Math.max(1, syncedStudents)
    });
    const faculties = await listFacultiesWithCounts(resolvedSemId);
    return jsonResponse(200, {
      faculty: faculties.find((f) => f.facultyId === facultyId) ?? record,
      faculties,
      semesterId: resolvedSemId,
      syncedStudents,
      message: `Saved ${facultyName}${syncedStudents > 0 ? ` and updated ${syncedStudents} assigned students` : ""}.`
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/manage-semesters.ts
var handler15 = async (event) => {
  try {
    requireMethod(event, ["GET", "POST"]);
    if (event.httpMethod === "GET") {
      await authenticateRequest(event);
      const [semesters, policy, facultyCounts2] = await Promise.all([
        listSemesters(),
        getAttendancePolicy(),
        getFacultyCountsBySemester()
      ]);
      const enriched = semesters.map((sem) => ({
        ...sem,
        facultyCount: Math.max(
          facultyCounts2.get(sem.semesterId) ?? 0,
          sem.facultyCount ?? (sem.semesterId === "fall_2026_27" ? 8 : 0)
        )
      }));
      return jsonResponse(200, { semesters: enriched, activeSemesterId: policy.activeSemesterId });
    }
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "manage_semesters"
    });
    const body = parseJsonBody(event);
    const semesterName = (body.semesterName ?? "").trim();
    const semesterId = normalizeSemesterId(body.semesterId || semesterName);
    const academicYear = (body.academicYear ?? "").trim();
    const startDate = (body.startDate ?? "").trim();
    const endDate = (body.endDate ?? "").trim();
    const status = body.status ?? "Active";
    if (!semesterName || semesterName.length < 3) {
      throw new HttpError(400, "Semester name is required (e.g., Fall Semester 2026\u201327).", "VALIDATION_ERROR");
    }
    if (!isValidSemesterId(semesterId)) {
      throw new HttpError(
        400,
        "Semester ID must contain 3\u201340 lowercase letters, numbers, or underscores (e.g., winter_2026_27).",
        "VALIDATION_ERROR"
      );
    }
    if (!academicYear) {
      throw new HttpError(400, "Academic year is required (e.g., 2026\u201327).", "VALIDATION_ERROR");
    }
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
      throw new HttpError(
        400,
        "Valid startDate and endDate (YYYY-MM-DD, endDate >= startDate) are required.",
        "VALIDATION_ERROR"
      );
    }
    if (!SEMESTER_STATUSES.includes(status)) {
      throw new HttpError(
        400,
        `Semester status must be one of: ${SEMESTER_STATUSES.join(", ")}.`,
        "VALIDATION_ERROR"
      );
    }
    const existingList = await listSemesters();
    const existingSem = existingList.find((s) => s.semesterId === semesterId);
    const isUpdate = Boolean(existingSem);
    const rawFacultyCount = body.facultyCount !== void 0 && body.facultyCount !== "" ? Number(body.facultyCount) : existingSem?.facultyCount ?? 8;
    if (!Number.isInteger(rawFacultyCount) || rawFacultyCount < 1 || rawFacultyCount > 50) {
      throw new HttpError(
        400,
        "Number of faculties must be a whole number between 1 and 50.",
        "VALIDATION_ERROR"
      );
    }
    const saved = await upsertSemester({
      semesterId,
      semesterName,
      academicYear,
      startDate,
      endDate,
      status,
      facultyCount: rawFacultyCount,
      adminUid: authCtx.uid
    });
    const provisionedFaculties = await ensureFacultiesForSemester(
      saved.semesterId,
      rawFacultyCount
    );
    const [allSemestersRaw, facultyCounts] = await Promise.all([
      listSemesters(),
      getFacultyCountsBySemester()
    ]);
    const allSemesters = allSemestersRaw.map((sem) => ({
      ...sem,
      facultyCount: Math.max(
        facultyCounts.get(sem.semesterId) ?? 0,
        sem.facultyCount ?? (sem.semesterId === "fall_2026_27" ? 8 : 0)
      )
    }));
    const currentPolicy = await getAttendancePolicy();
    if (body.setAsActive || status === "Active") {
      await saveAttendancePolicy(
        {
          ...currentPolicy,
          activeSemesterId: saved.semesterId,
          activeSemester: saved.semesterName,
          availableSemesters: allSemesters.map((s) => s.semesterName)
        },
        authCtx.uid
      );
    } else {
      await saveAttendancePolicy(
        {
          ...currentPolicy,
          availableSemesters: allSemesters.map((s) => s.semesterName)
        },
        authCtx.uid
      );
    }
    await invalidateDashboardCache(saved.semesterId);
    await recordAuditLog({
      action: isUpdate ? "SEMESTER_UPDATED" : "SEMESTER_CREATED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: saved.semesterId,
      description: `${isUpdate ? "Updated" : "Created"} semester "${saved.semesterName}" (${saved.semesterId}, status: ${saved.status}, faculties: ${provisionedFaculties.length}).`,
      affectedRecords: 1
    });
    return jsonResponse(isUpdate ? 200 : 201, {
      semester: { ...saved, facultyCount: provisionedFaculties.length },
      semesters: allSemesters,
      message: isUpdate ? `Semester "${saved.semesterName}" updated (${provisionedFaculties.length} faculties ready).` : `Semester "${saved.semesterName}" created with ${provisionedFaculties.length} faculties.`
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/update-event.ts
var handler16 = async (event) => {
  try {
    requireMethod(event, ["POST", "PUT", "PATCH"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "manage_events"
    });
    const body = parseJsonBody(event);
    const eventId = (body.eventId ?? "").trim();
    if (!eventId) {
      throw new HttpError(400, "Event ID is required.", "MISSING_EVENT_ID");
    }
    const db = getAdminDb();
    const docRef = db.collection("events").doc(eventId);
    const [snap, policy] = await Promise.all([docRef.get(), getAttendancePolicy()]);
    if (!snap.exists) {
      throw new HttpError(404, "Event not found.", "EVENT_NOT_FOUND");
    }
    const existing = snap.data();
    const targetSemesterId = (body.semesterId ?? existing.semesterId ?? policy.activeSemesterId).trim().toLowerCase();
    const semesterDoc = await getSemesterById(targetSemesterId);
    const resolvedSemesterName = semesterDoc?.semesterName ?? body.semester ?? existing.semester ?? policy.activeSemester;
    const validation = validateEventPayload({
      eventName: body.eventName ?? existing.eventName,
      description: body.description ?? existing.description,
      eventDate: body.eventDate ?? existing.eventDate,
      startTime: body.startTime ?? existing.startTime,
      endTime: body.endTime ?? existing.endTime,
      venue: body.venue ?? existing.venue,
      category: body.category ?? existing.category,
      semesterId: targetSemesterId,
      semester: resolvedSemesterName,
      creditHours: body.creditHours ?? existing.creditHours,
      eligibleForAttendance: body.eligibleForAttendance !== void 0 ? body.eligibleForAttendance : existing.eligibleForAttendance !== false,
      status: body.status ?? existing.status,
      notes: body.notes ?? existing.notes
    });
    if (!validation.valid || !validation.data) {
      throw new HttpError(400, validation.errors.join(" "), "VALIDATION_ERROR", {
        errors: validation.errors
      });
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updatedEvent = {
      ...existing,
      ...validation.data,
      eventId,
      attendanceCount: existing.attendanceCount ?? 0,
      totalHoursDistributed: existing.totalHoursDistributed ?? 0,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
      updatedAt: now
    };
    await docRef.set(updatedEvent, { merge: true });
    const affectedSemesters = Array.from(
      /* @__PURE__ */ new Set([existing.semesterId || policy.activeSemesterId, updatedEvent.semesterId])
    );
    const statusChanged = existing.status !== updatedEvent.status;
    const semesterChanged = existing.semesterId !== updatedEvent.semesterId;
    const eligibilityChanged = existing.eligibleForAttendance !== false !== (updatedEvent.eligibleForAttendance !== false);
    if (statusChanged || semesterChanged || eligibilityChanged) {
      for (const semId of affectedSemesters) {
        await recalculateSemesterSummaries(semId, policy);
        await invalidateDashboardCache(semId);
      }
    } else {
      await invalidateDashboardCache(updatedEvent.semesterId);
    }
    await recordAuditLog({
      action: "EVENT_UPDATED",
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId,
      semesterId: updatedEvent.semesterId,
      description: `Updated event "${updatedEvent.eventName}" (date: ${updatedEvent.eventDate}, hours: ${updatedEvent.creditHours}, status: ${updatedEvent.status}).`,
      affectedRecords: 1
    });
    return jsonResponse(200, {
      event: updatedEvent,
      message: "Event updated successfully."
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/lib/bulkUploadProcessor.ts
import { FieldValue as FieldValue2 } from "firebase-admin/firestore";
var SAFE_STUDENTS_PER_BATCH = 200;
async function processSingleUploadBatch(uploadId, batchIndex) {
  const db = getAdminDb();
  const uploadRef = db.collection("attendanceUploads").doc(uploadId);
  const batchRef = uploadRef.collection("batches").doc(String(batchIndex));
  const [uploadSnap, batchSnap] = await Promise.all([uploadRef.get(), batchRef.get()]);
  if (!uploadSnap.exists) {
    throw new Error(`Upload job ${uploadId} not found.`);
  }
  if (!batchSnap.exists) {
    throw new Error(`Batch #${batchIndex} not found for upload job ${uploadId}.`);
  }
  const uploadJob = uploadSnap.data();
  const batchDoc = batchSnap.data();
  if (batchDoc.status === "completed") {
    return {
      batchOutcome: {
        batchIndex,
        status: "completed",
        acceptedCount: batchDoc.acceptedCount,
        alreadyMarkedCount: batchDoc.alreadyMarkedCount,
        failedCount: 0
      },
      uploadJob
    };
  }
  const eventRef = db.collection("events").doc(uploadJob.eventId);
  const [eventSnap, policy, semesterDoc] = await Promise.all([
    eventRef.get(),
    getAttendancePolicy(),
    getSemesterById(uploadJob.semesterId)
  ]);
  if (!eventSnap.exists) {
    throw new Error(`Event ${uploadJob.eventId} no longer exists.`);
  }
  const nssEvent = eventSnap.data();
  const effectiveSemesterId = (nssEvent.semesterId || uploadJob.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
  const semesterName = semesterDoc?.semesterName ?? nssEvent.semester;
  const regNos = batchDoc.registrationNumbers;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await batchRef.set(
    {
      status: "processing",
      attempts: (batchDoc.attempts ?? 0) + 1,
      updatedAt: now
    },
    { merge: true }
  );
  try {
    const attendanceIds = regNos.map((r) => buildAttendanceDocId(uploadJob.eventId, r));
    const summaryIds = regNos.map((r) => buildStudentSummaryDocId(effectiveSemesterId, r));
    const [existingAttendance, existingSummaries, rosterMap] = await Promise.all([
      fetchDocsInChunks("attendance", attendanceIds),
      fetchDocsInChunks("studentSummaries", summaryIds),
      fetchDocsInChunks("studentRoster", regNos)
    ]);
    const writeBatch = db.batch();
    let acceptedCount = 0;
    let alreadyMarkedCount = 0;
    for (const regNo of regNos) {
      const rosterEntry = rosterMap.get(regNo);
      if (!isStudentInSemesterRoster(rosterEntry, effectiveSemesterId)) {
        continue;
      }
      const attendanceId = buildAttendanceDocId(uploadJob.eventId, regNo);
      if (existingAttendance.has(attendanceId)) {
        alreadyMarkedCount += 1;
        continue;
      }
      const attendanceRecord = {
        attendanceId,
        eventId: uploadJob.eventId,
        semesterId: effectiveSemesterId,
        eventNameSnapshot: nssEvent.eventName,
        eventDateSnapshot: nssEvent.eventDate,
        categorySnapshot: nssEvent.category || "Community Service",
        semesterSnapshot: semesterName,
        registrationNumber: regNo,
        creditHoursSnapshot: nssEvent.creditHours,
        attendanceStatus: "Present",
        markedBy: uploadJob.uploadedBy,
        uploadedAt: now
      };
      writeBatch.create(db.collection("attendance").doc(attendanceId), attendanceRecord);
      const summaryId = buildStudentSummaryDocId(effectiveSemesterId, regNo);
      const prevSummary = existingSummaries.get(summaryId);
      const semFac = rosterEntry?.semesterFaculties?.[effectiveSemesterId];
      const nextEventsAttended = (prevSummary?.eventsAttended ?? 0) + 1;
      const nextTotalHours = Math.round(((prevSummary?.totalCreditHours ?? 0) + nssEvent.creditHours) * 100) / 100;
      const computed = computePercentageFromCounters({
        eventsAttended: nextEventsAttended,
        eligibleEventCount,
        totalCreditHours: nextTotalHours,
        policy
      });
      const nextSummary = {
        summaryId,
        registrationNumber: regNo,
        studentName: prevSummary?.studentName ?? rosterEntry?.studentName ?? "",
        programme: prevSummary?.programme ?? rosterEntry?.programme ?? "",
        email: prevSummary?.email ?? rosterEntry?.email ?? "",
        facultyId: prevSummary?.facultyId || semFac?.facultyId || rosterEntry?.facultyId || "",
        facultyName: prevSummary?.facultyName || semFac?.facultyName || rosterEntry?.facultyName || "",
        department: prevSummary?.department ?? rosterEntry?.department ?? "",
        academicYear: prevSummary?.academicYear ?? rosterEntry?.academicYear ?? "",
        semesterId: effectiveSemesterId,
        semesterName,
        enrolledInRoster: true,
        isActive: rosterEntry ? rosterEntry.isActive !== false : true,
        isVerified: prevSummary?.isVerified ?? Boolean(rosterEntry?.linkedUid),
        linkedUid: prevSummary?.linkedUid ?? rosterEntry?.linkedUid ?? null,
        eventsAttended: nextEventsAttended,
        totalCreditHours: nextTotalHours,
        eligibleEventCount,
        attendancePercentage: computed.attendancePercentage,
        lastUpdated: now
      };
      writeBatch.set(db.collection("studentSummaries").doc(summaryId), nextSummary, {
        merge: true
      });
      acceptedCount += 1;
    }
    if (acceptedCount > 0) {
      writeBatch.update(eventRef, {
        attendanceCount: FieldValue2.increment(acceptedCount),
        totalHoursDistributed: FieldValue2.increment(
          Math.round(acceptedCount * nssEvent.creditHours * 100) / 100
        ),
        updatedAt: now
      });
    }
    writeBatch.set(
      batchRef,
      {
        status: "completed",
        acceptedCount,
        alreadyMarkedCount,
        failedCount: 0,
        lastError: FieldValue2.delete(),
        updatedAt: now
      },
      { merge: true }
    );
    await writeBatch.commit();
    const refreshedJob = await reconcileUploadJobStatus(uploadId);
    return {
      batchOutcome: {
        batchIndex,
        status: "completed",
        acceptedCount,
        alreadyMarkedCount,
        failedCount: 0
      },
      uploadJob: refreshedJob
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Batch write failed.";
    await batchRef.set(
      {
        status: "failed",
        failedCount: regNos.length,
        lastError: errorMsg,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      },
      { merge: true }
    );
    const refreshedJob = await reconcileUploadJobStatus(uploadId);
    return {
      batchOutcome: {
        batchIndex,
        status: "failed",
        acceptedCount: 0,
        alreadyMarkedCount: 0,
        failedCount: regNos.length,
        error: errorMsg
      },
      uploadJob: refreshedJob
    };
  }
}
async function reconcileUploadJobStatus(uploadId) {
  const db = getAdminDb();
  const uploadRef = db.collection("attendanceUploads").doc(uploadId);
  const [uploadSnap, batchesSnap] = await Promise.all([
    uploadRef.get(),
    uploadRef.collection("batches").get()
  ]);
  const job = uploadSnap.data();
  const batches = batchesSnap.docs.map((d) => d.data());
  let completedBatches = 0;
  let batchAccepted = 0;
  let batchAlreadyMarked = 0;
  let failedCount = 0;
  const failedBatches = [];
  let hasPendingOrProcessing = false;
  for (const b of batches) {
    if (b.status === "completed") {
      completedBatches += 1;
      batchAccepted += b.acceptedCount ?? 0;
      batchAlreadyMarked += b.alreadyMarkedCount ?? 0;
    } else if (b.status === "failed") {
      failedBatches.push(b.batchIndex);
      failedCount += b.failedCount ?? b.registrationNumbers.length;
    } else {
      hasPendingOrProcessing = true;
    }
  }
  failedBatches.sort((a, b) => a - b);
  const alreadyExistingTotal = (job.alreadyExistingCount ?? 0) + 0;
  const baseAlready = job.baseAlreadyExistingCount ?? alreadyExistingTotal;
  const totalAlreadyExisting = baseAlready + batchAlreadyMarked;
  const totalRejected = (job.invalidCount ?? 0) + (job.duplicateCount ?? 0) + (job.notInRosterCount ?? 0) + totalAlreadyExisting + failedCount;
  let nextStatus = "processing";
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let completedAt = job.completedAt;
  if (!hasPendingOrProcessing) {
    completedAt = now;
    if (failedBatches.length === 0) {
      nextStatus = "completed";
    } else if (completedBatches > 0) {
      nextStatus = "completed_with_errors";
    } else {
      nextStatus = "failed";
    }
  }
  const wasAlreadyTerminal = job.uploadStatus === "completed" || job.uploadStatus === "completed_with_errors" || job.uploadStatus === "failed";
  const updated = {
    ...job,
    totalAccepted: batchAccepted,
    alreadyExistingCount: totalAlreadyExisting,
    totalRejected,
    failedCount,
    completedBatches,
    failedBatches,
    uploadStatus: nextStatus,
    updatedAt: now,
    ...completedAt ? { completedAt } : {}
  };
  await uploadRef.set(updated, { merge: true });
  if (!hasPendingOrProcessing && !wasAlreadyTerminal) {
    await invalidateDashboardCache(job.semesterId);
    await recordAuditLog({
      action: "ATTENDANCE_UPLOADED",
      performedBy: job.uploadedBy,
      performedByEmail: job.uploadedByEmail,
      eventId: job.eventId,
      semesterId: job.semesterId,
      description: `Bulk attendance upload (${job.source.toUpperCase()}) for "${job.eventName}": ${batchAccepted} uploaded, ${totalAlreadyExisting} already existing, ${failedCount} failed across ${job.totalBatches} batch(es).`,
      affectedRecords: batchAccepted
    });
  }
  return updated;
}

// netlify/functions/upload-attendance.ts
var MAX_RECORDS_PER_UPLOAD = 15e3;
var MAX_REJECTED_ITEMS_IN_RESPONSE = 500;
async function validateAttendanceList(eventId, rawList) {
  const db = getAdminDb();
  const eventSnap = await db.collection("events").doc(eventId).get();
  if (!eventSnap.exists) {
    throw new HttpError(404, "Selected event was not found.", "EVENT_NOT_FOUND");
  }
  const nssEvent = eventSnap.data();
  if (nssEvent.status === "Archived") {
    throw new HttpError(
      400,
      "Cannot upload attendance to an archived event. Restore the event first if needed.",
      "EVENT_ARCHIVED"
    );
  }
  const seen = /* @__PURE__ */ new Set();
  const candidateRegNos = [];
  const rejected = [];
  let duplicateCount = 0;
  let invalidCount = 0;
  for (const rawItem of rawList) {
    const normalized = normalizeRegistrationNumber(String(rawItem ?? ""));
    if (!normalized) continue;
    if (!isValidVitRegistrationNumber(normalized)) {
      invalidCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: normalized,
          reason: "INVALID_FORMAT",
          message: "Invalid registration number format (expected e.g. 23MID0283)."
        });
      }
      continue;
    }
    if (seen.has(normalized)) {
      duplicateCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: normalized,
          reason: "DUPLICATE_IN_SUBMISSION",
          message: "Duplicate entry within this upload submission."
        });
      }
      continue;
    }
    seen.add(normalized);
    candidateRegNos.push(normalized);
  }
  const attendanceDocIds = candidateRegNos.map(
    (regNo) => buildAttendanceDocId(eventId, regNo)
  );
  const eventSemesterId = (nssEvent.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const eventSemesterLabel = nssEvent.semester || eventSemesterId;
  const [rosterMap, existingAttendanceMap] = await Promise.all([
    fetchDocsInChunks("studentRoster", candidateRegNos),
    fetchDocsInChunks("attendance", attendanceDocIds)
  ]);
  const validRegistrationNumbers = [];
  let notInRosterCount = 0;
  let alreadyMarkedCount = 0;
  for (const regNo of candidateRegNos) {
    const rosterEntry = rosterMap.get(regNo);
    if (!isStudentInSemesterRoster(rosterEntry, eventSemesterId)) {
      notInRosterCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: regNo,
          reason: "NOT_IN_ROSTER",
          message: `Not an EXC student in ${eventSemesterLabel} roster (excluded \u2014 only ${eventSemesterLabel} EXC students are counted).`
        });
      }
      continue;
    }
    const attendanceId = buildAttendanceDocId(eventId, regNo);
    if (existingAttendanceMap.has(attendanceId)) {
      alreadyMarkedCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: regNo,
          reason: "ALREADY_MARKED",
          message: "Attendance is already recorded for this student and event."
        });
      }
      continue;
    }
    validRegistrationNumbers.push(regNo);
  }
  const totalSubmitted = validRegistrationNumbers.length + duplicateCount + invalidCount + notInRosterCount + alreadyMarkedCount;
  const totalRejectedCount = duplicateCount + invalidCount + notInRosterCount + alreadyMarkedCount;
  const validStudentPreview = validRegistrationNumbers.slice(0, 100).map((regNo) => {
    const entry = rosterMap.get(regNo);
    return {
      registrationNumber: regNo,
      studentName: entry?.studentName || "",
      email: entry?.email || "",
      department: entry?.department || ""
    };
  });
  const preview = {
    eventId,
    eventName: nssEvent.eventName,
    eventDate: nssEvent.eventDate,
    semesterId: nssEvent.semesterId || "fall_2026_27",
    semesterName: nssEvent.semester || "Fall Semester 2026\u201327",
    creditHours: nssEvent.creditHours,
    totalSubmitted,
    validCount: validRegistrationNumbers.length,
    duplicateCount,
    invalidCount,
    notInRosterCount,
    alreadyMarkedCount,
    estimatedBatches: Math.ceil(validRegistrationNumbers.length / SAFE_STUDENTS_PER_BATCH),
    batchSize: SAFE_STUDENTS_PER_BATCH,
    validRegistrationNumbers,
    validStudentPreview,
    rejected,
    rejectedTruncated: totalRejectedCount > MAX_REJECTED_ITEMS_IN_RESPONSE
  };
  return { preview, nssEvent };
}
var handler17 = async (event) => {
  try {
    requireMethod(event, ["POST"]);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: "upload_attendance"
    });
    enforceRateLimit(`upload-attendance:${authCtx.uid}`, 120, 5 * 60 * 1e3);
    const body = parseJsonBody(event);
    const mode = body.mode ?? (body.dryRun === true ? "preview" : "init_job");
    if (mode === "process_batch") {
      const uploadId = (body.uploadId ?? "").trim();
      const batchIndex = Number(body.batchIndex);
      if (!uploadId || !Number.isInteger(batchIndex) || batchIndex < 0) {
        throw new HttpError(400, "Valid uploadId and batchIndex are required.", "INVALID_BATCH");
      }
      const outcome = await processSingleUploadBatch(uploadId, batchIndex);
      return jsonResponse(200, outcome);
    }
    if (mode === "retry_failed") {
      const uploadId = (body.uploadId ?? "").trim();
      if (!uploadId) {
        throw new HttpError(400, "uploadId is required to retry failed batches.", "MISSING_UPLOAD_ID");
      }
      const db2 = getAdminDb();
      const uploadSnap = await db2.collection("attendanceUploads").doc(uploadId).get();
      if (!uploadSnap.exists) {
        throw new HttpError(404, "Upload job not found.", "UPLOAD_NOT_FOUND");
      }
      const job = uploadSnap.data();
      const failedIndexes = job.failedBatches ?? [];
      if (failedIndexes.length === 0) {
        return jsonResponse(200, {
          uploadJob: job,
          retriedCount: 0,
          message: "No failed batches to retry."
        });
      }
      let latestJob = job;
      for (const idx of failedIndexes) {
        const res = await processSingleUploadBatch(uploadId, idx);
        latestJob = res.uploadJob;
      }
      await invalidateDashboardCache(latestJob.semesterId);
      await recordAuditLog({
        action: "ATTENDANCE_BATCH_RETRIED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        eventId: latestJob.eventId,
        semesterId: latestJob.semesterId,
        description: `Retried ${failedIndexes.length} failed batch(es) for upload ${uploadId}. Total accepted is now ${latestJob.totalAccepted}.`,
        affectedRecords: latestJob.totalAccepted
      });
      return jsonResponse(200, {
        uploadJob: latestJob,
        retriedCount: failedIndexes.length,
        message: `Retried ${failedIndexes.length} failed batch(es).`
      });
    }
    if (mode === "remove") {
      const eventId2 = (body.eventId ?? "").trim();
      const removeAll = body.removeAll === true;
      if (!eventId2) {
        throw new HttpError(400, "Please select an event first.", "MISSING_EVENT_ID");
      }
      const db2 = getAdminDb();
      const eventRef = db2.collection("events").doc(eventId2);
      const [eventSnap, policy] = await Promise.all([eventRef.get(), getAttendancePolicy()]);
      if (!eventSnap.exists) {
        throw new HttpError(404, "Selected event was not found.", "EVENT_NOT_FOUND");
      }
      const nssEvent = eventSnap.data();
      const eventSemesterId = (nssEvent.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
      const semesterDoc = await getSemesterById(eventSemesterId);
      const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
      const recordsToRemove = [];
      if (removeAll) {
        const allAttSnap = await db2.collection("attendance").where("eventId", "==", eventId2).get();
        allAttSnap.docs.forEach((doc) => {
          recordsToRemove.push({
            docId: doc.id,
            record: doc.data()
          });
        });
      } else {
        const rawRegNos = Array.isArray(body.registrationNumbers) ? body.registrationNumbers : [];
        const uniqueRegNos = Array.from(
          new Set(
            rawRegNos.map((r) => normalizeRegistrationNumber(String(r ?? ""))).filter(Boolean)
          )
        );
        if (uniqueRegNos.length === 0) {
          throw new HttpError(
            400,
            "Select or enter at least one student registration number to remove.",
            "MISSING_REG_NO"
          );
        }
        const docIds = uniqueRegNos.map((regNo) => buildAttendanceDocId(eventId2, regNo));
        const existingMap = await fetchDocsInChunks("attendance", docIds);
        existingMap.forEach((record, docId) => {
          recordsToRemove.push({ docId, record });
        });
      }
      if (recordsToRemove.length === 0) {
        return jsonResponse(200, {
          eventId: eventId2,
          semesterId: eventSemesterId,
          removedCount: 0,
          remainingAttendanceCount: Number(nssEvent.attendanceCount ?? 0),
          removedRegistrationNumbers: [],
          message: "No matching marked attendance records were found for this event."
        });
      }
      const affectedRegNos = Array.from(
        new Set(
          recordsToRemove.map((item) => normalizeRegistrationNumber(item.record.registrationNumber || "")).filter(Boolean)
        )
      );
      const summaryIds = affectedRegNos.map(
        (regNo) => buildStudentSummaryDocId(eventSemesterId, regNo)
      );
      const summaryMap = await fetchDocsInChunks(
        "studentSummaries",
        summaryIds
      );
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      for (const chunk of chunkArray(recordsToRemove, 180)) {
        const batch = db2.batch();
        for (const item of chunk) {
          batch.delete(db2.collection("attendance").doc(item.docId));
          const regNo = normalizeRegistrationNumber(item.record.registrationNumber || "");
          const summaryId = buildStudentSummaryDocId(eventSemesterId, regNo);
          const prevSummary = summaryMap.get(summaryId);
          if (prevSummary && item.record.attendanceStatus === "Present") {
            const removedHours = Number(item.record.creditHoursSnapshot) || 0;
            const nextEventsAttended = Math.max(0, (prevSummary.eventsAttended ?? 0) - 1);
            const nextTotalHours = Math.max(
              0,
              Math.round(((prevSummary.totalCreditHours ?? 0) - removedHours) * 100) / 100
            );
            const computed = computePercentageFromCounters({
              eventsAttended: nextEventsAttended,
              eligibleEventCount,
              totalCreditHours: nextTotalHours,
              policy
            });
            batch.set(
              db2.collection("studentSummaries").doc(summaryId),
              {
                eventsAttended: nextEventsAttended,
                totalCreditHours: nextTotalHours,
                eligibleEventCount,
                attendancePercentage: computed.attendancePercentage,
                lastUpdated: now2
              },
              { merge: true }
            );
          }
        }
        await batch.commit();
      }
      let remainingAttendanceCount = 0;
      let remainingHours = 0;
      if (!removeAll) {
        const remainingSnap = await db2.collection("attendance").where("eventId", "==", eventId2).select("attendanceStatus", "creditHoursSnapshot").get();
        remainingSnap.docs.forEach((doc) => {
          if (doc.get("attendanceStatus") === "Present") {
            remainingAttendanceCount += 1;
            remainingHours += Number(doc.get("creditHoursSnapshot")) || 0;
          }
        });
      }
      remainingHours = Math.round(remainingHours * 100) / 100;
      await eventRef.set(
        {
          attendanceCount: remainingAttendanceCount,
          totalHoursDistributed: remainingHours,
          updatedAt: now2
        },
        { merge: true }
      );
      await invalidateDashboardCache(eventSemesterId);
      const sampleList = affectedRegNos.slice(0, 5).join(", ");
      const suffix = affectedRegNos.length > 5 ? ` +${affectedRegNos.length - 5} more` : "";
      await recordAuditLog({
        action: "ATTENDANCE_REMOVED",
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        eventId: eventId2,
        semesterId: eventSemesterId,
        description: removeAll ? `Cleared all ${recordsToRemove.length} marked attendance record(s) from "${nssEvent.eventName}".` : `Removed marked attendance for ${recordsToRemove.length} student(s) (${sampleList}${suffix}) from "${nssEvent.eventName}".`,
        affectedRecords: recordsToRemove.length
      });
      return jsonResponse(200, {
        eventId: eventId2,
        semesterId: eventSemesterId,
        removedCount: recordsToRemove.length,
        remainingAttendanceCount,
        removedRegistrationNumbers: affectedRegNos,
        message: removeAll ? `Cleared all ${recordsToRemove.length} marked attendance record(s) from "${nssEvent.eventName}".` : recordsToRemove.length === 1 ? `Removed marked attendance for ${affectedRegNos[0]} from "${nssEvent.eventName}".` : `Removed marked attendance for ${recordsToRemove.length} students from "${nssEvent.eventName}".`
      });
    }
    if (mode === "submit_zero") {
      const eventId2 = (body.eventId ?? "").trim();
      if (!eventId2) {
        throw new HttpError(400, "Please select an event first.", "MISSING_EVENT_ID");
      }
      const db2 = getAdminDb();
      const eventRef = db2.collection("events").doc(eventId2);
      const eventSnap = await eventRef.get();
      if (!eventSnap.exists) {
        throw new HttpError(404, "Selected event was not found.", "EVENT_NOT_FOUND");
      }
      const nssEvent = eventSnap.data();
      if (nssEvent.status === "Archived") {
        throw new HttpError(
          400,
          "Cannot submit attendance to an archived event. Restore the event first if needed.",
          "EVENT_ARCHIVED"
        );
      }
      const eventSemesterId = (nssEvent.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
      const uploadRef2 = db2.collection("attendanceUploads").doc();
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      const jobDoc2 = {
        uploadId: uploadRef2.id,
        eventId: eventId2,
        eventName: nssEvent.eventName,
        semesterId: eventSemesterId,
        uploadedBy: authCtx.uid,
        uploadedByEmail: authCtx.email,
        source: "manual",
        totalSubmitted: 0,
        totalValid: 0,
        totalAccepted: 0,
        totalRejected: 0,
        alreadyExistingCount: 0,
        baseAlreadyExistingCount: 0,
        invalidCount: 0,
        duplicateCount: 0,
        notInRosterCount: 0,
        failedCount: 0,
        totalBatches: 0,
        completedBatches: 0,
        failedBatches: [],
        batchSize: SAFE_STUDENTS_PER_BATCH,
        timestamp: now2,
        updatedAt: now2,
        uploadStatus: "completed",
        completedAt: now2
      };
      const writeBatch = db2.batch();
      writeBatch.set(uploadRef2, jobDoc2);
      writeBatch.set(
        eventRef,
        {
          attendanceCount: Number(nssEvent.attendanceCount ?? 0),
          updatedAt: now2
        },
        { merge: true }
      );
      await writeBatch.commit();
      await Promise.all([
        invalidateDashboardCache(eventSemesterId),
        recordAuditLog({
          action: "ATTENDANCE_UPLOADED",
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          eventId: eventId2,
          semesterId: eventSemesterId,
          description: `Submitted attendance for "${nssEvent.eventName}" as 0 EXC students attended.`,
          affectedRecords: 0
        })
      ]);
      return jsonResponse(200, {
        uploadJob: jobDoc2,
        message: `Attendance submitted for "${nssEvent.eventName}" with 0 EXC students attended.`
      });
    }
    const eventId = (body.eventId ?? "").trim();
    const rawList = Array.isArray(body.registrationNumbers) ? body.registrationNumbers : [];
    const source = body.source === "csv" ? "csv" : "manual";
    if (!eventId) {
      throw new HttpError(400, "Please select an event before uploading attendance.", "MISSING_EVENT_ID");
    }
    if (rawList.length === 0) {
      throw new HttpError(400, "No registration numbers were submitted.", "EMPTY_SUBMISSION");
    }
    if (rawList.length > MAX_RECORDS_PER_UPLOAD) {
      throw new HttpError(
        400,
        `A single upload cannot exceed ${MAX_RECORDS_PER_UPLOAD.toLocaleString()} registration numbers.`,
        "TOO_MANY_RECORDS"
      );
    }
    const { preview } = await validateAttendanceList(eventId, rawList);
    if (mode === "preview") {
      return jsonResponse(200, preview);
    }
    const db = getAdminDb();
    const uploadRef = db.collection("attendanceUploads").doc();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const chunks = chunkArray(preview.validRegistrationNumbers, SAFE_STUDENTS_PER_BATCH);
    const jobDoc = {
      uploadId: uploadRef.id,
      eventId: preview.eventId,
      eventName: preview.eventName,
      semesterId: preview.semesterId,
      uploadedBy: authCtx.uid,
      uploadedByEmail: authCtx.email,
      source,
      totalSubmitted: preview.totalSubmitted,
      totalValid: preview.validCount,
      totalAccepted: 0,
      totalRejected: preview.duplicateCount + preview.invalidCount + preview.notInRosterCount + preview.alreadyMarkedCount,
      alreadyExistingCount: preview.alreadyMarkedCount,
      baseAlreadyExistingCount: preview.alreadyMarkedCount,
      invalidCount: preview.invalidCount,
      duplicateCount: preview.duplicateCount,
      notInRosterCount: preview.notInRosterCount,
      failedCount: 0,
      totalBatches: chunks.length,
      completedBatches: 0,
      failedBatches: [],
      batchSize: SAFE_STUDENTS_PER_BATCH,
      timestamp: now,
      updatedAt: now,
      uploadStatus: chunks.length === 0 ? "completed" : "queued",
      ...chunks.length === 0 ? { completedAt: now } : {}
    };
    const initBatch = db.batch();
    initBatch.set(uploadRef, jobDoc);
    chunks.forEach((regChunk, idx) => {
      const batchDoc = {
        batchIndex: idx,
        registrationNumbers: regChunk,
        status: "pending",
        acceptedCount: 0,
        alreadyMarkedCount: 0,
        failedCount: 0,
        attempts: 0,
        updatedAt: now
      };
      initBatch.set(uploadRef.collection("batches").doc(String(idx)), batchDoc);
    });
    await initBatch.commit();
    if (chunks.length === 0) {
      await Promise.all([
        db.collection("events").doc(preview.eventId).set(
          {
            updatedAt: now
          },
          { merge: true }
        ),
        invalidateDashboardCache(preview.semesterId),
        recordAuditLog({
          action: "ATTENDANCE_UPLOADED",
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          eventId: preview.eventId,
          semesterId: preview.semesterId,
          description: `Submitted attendance (${source.toUpperCase()}) for "${preview.eventName}": 0 new EXC students matched (${preview.notInRosterCount} non-EXC/other-semester excluded, ${preview.alreadyMarkedCount} already marked out of ${preview.totalSubmitted} submitted).`,
          affectedRecords: 0
        })
      ]);
    }
    return jsonResponse(202, {
      uploadJob: jobDoc,
      preview,
      message: chunks.length === 0 ? `Attendance submitted for "${preview.eventName}" with 0 new EXC students matched.` : `Upload job ${uploadRef.id} queued across ${chunks.length} safe batch(es) of up to ${SAFE_STUDENTS_PER_BATCH} records each.`
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/upload-attendance-background.ts
var handler18 = async (event) => {
  try {
    requireMethod(event, ["POST"]);
    await authenticateRequest(event, { requireAdmin: true });
    const body = parseJsonBody(event);
    const uploadId = (body.uploadId ?? "").trim();
    if (!uploadId) {
      throw new HttpError(400, "uploadId is required.", "MISSING_UPLOAD_ID");
    }
    const db = getAdminDb();
    const batchesSnap = await db.collection("attendanceUploads").doc(uploadId).collection("batches").get();
    const pendingIndexes = batchesSnap.docs.map((d) => d.data()).filter((b) => b.status === "pending" || b.status === "failed").map((b) => b.batchIndex).sort((a, b) => a - b);
    for (const batchIndex of pendingIndexes) {
      await processSingleUploadBatch(uploadId, batchIndex);
    }
    return jsonResponse(200, {
      uploadId,
      processedBatches: pendingIndexes.length
    });
  } catch (err) {
    return handleError(err);
  }
};

// netlify/functions/lib/studentVerifier.ts
var FirestoreRosterVerifier = class {
  async verifyStudentOwnership(params) {
    const regNo = normalizeRegistrationNumber(params.registrationNumber);
    const authEmail = normalizeEmail(params.authenticatedEmail);
    if (!isValidVitRegistrationNumber(regNo)) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: "INVALID_FORMAT",
        message: "Invalid Registration Number format. Expected format like 23MID0283 or 25BBA0017."
      };
    }
    if (!params.isAdmin && !isValidVitStudentEmail(authEmail)) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: "EMAIL_MISMATCH",
        message: "Only official institutional Google accounts may access student records."
      };
    }
    const db = getAdminDb();
    const rosterSnap = await db.collection("studentRoster").doc(regNo).get();
    if (!rosterSnap.exists) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: "NOT_FOUND_IN_ROSTER",
        message: "This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator."
      };
    }
    const rosterEntry = rosterSnap.data();
    if (rosterEntry.isActive === false) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: "INACTIVE_ROSTER_RECORD",
        message: "This student roster record is currently inactive. Please contact your NSS Student coordinator."
      };
    }
    return {
      verified: true,
      registrationNumber: regNo,
      message: "Student found in the NSS EXC student database."
    };
  }
};
function getStudentIdentityVerifier() {
  return new FirestoreRosterVerifier();
}

// netlify/functions/verify-student.ts
var handler19 = async (event) => {
  try {
    requireMethod(event, ["POST"]);
    const authCtx = await authenticateRequest(event);
    enforceRateLimit(`verify:${authCtx.uid}`, 60, 5 * 60 * 1e3);
    const body = parseJsonBody(event);
    const rawRegNo = typeof body.registrationNumber === "string" ? body.registrationNumber : "";
    const regNo = normalizeRegistrationNumber(rawRegNo);
    if (!regNo) {
      throw new HttpError(400, "Please enter a Registration Number.", "MISSING_REG_NO");
    }
    const verifier = getStudentIdentityVerifier();
    const verification = await verifier.verifyStudentOwnership({
      uid: authCtx.uid,
      authenticatedEmail: authCtx.email,
      registrationNumber: regNo,
      isAdmin: authCtx.isAdmin
    });
    if (!verification.verified) {
      const statusCode = verification.reason === "INVALID_FORMAT" ? 400 : verification.reason === "NOT_FOUND_IN_ROSTER" ? 404 : 403;
      throw new HttpError(
        statusCode,
        verification.message,
        verification.reason ?? "VERIFICATION_FAILED"
      );
    }
    const db = getAdminDb();
    const userRef = db.collection("users").doc(authCtx.uid);
    const rosterRef = db.collection("studentRoster").doc(regNo);
    const [userSnap, rosterSnap] = await Promise.all([userRef.get(), rosterRef.get()]);
    if (!rosterSnap.exists) {
      throw new HttpError(
        404,
        "This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.",
        "NOT_FOUND_IN_ROSTER"
      );
    }
    const rosterData = rosterSnap.data();
    const existingUser = userSnap.exists ? userSnap.data() : authCtx.userProfile;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const nextProfile = {
      ...existingUser,
      uid: authCtx.uid,
      email: authCtx.email,
      displayName: rosterData.studentName || existingUser.displayName || authCtx.displayName || "",
      programme: rosterData.programme || "",
      facultyId: rosterData.facultyId || null,
      facultyName: rosterData.facultyName || "",
      department: rosterData.department || "",
      academicYear: rosterData.academicYear || "",
      registrationNumber: regNo,
      role: authCtx.role,
      adminRole: authCtx.adminRole ?? null,
      isVerified: true,
      updatedAt: now
    };
    await userRef.set(nextProfile, { merge: true });
    return jsonResponse(200, {
      user: nextProfile,
      message: `Loaded attendance record for ${regNo}.`
    });
  } catch (err) {
    return handleError(err);
  }
};

// server/vercel-fn.ts
var HANDLERS = {
  "admin-settings": handler,
  "archive-event": handler2,
  "auth-session": handler3,
  "create-event": handler4,
  "export-attendance": handler5,
  "get-admin-dashboard": handler6,
  "get-event-attendance": handler7,
  "get-student-attendance": handler8,
  "get-student-records": handler9,
  "get-student-summary": handler10,
  "get-upload-status": handler11,
  "import-student-roster": handler12,
  "list-events": handler13,
  "manage-faculties": handler14,
  "manage-semesters": handler15,
  "update-event": handler16,
  "upload-attendance": handler17,
  "upload-attendance-background": handler18,
  "verify-student": handler19
};
function resolveFunctionName(url) {
  const fromQuery = url.searchParams.get("__fn")?.trim();
  if (fromQuery) return fromQuery;
  const match = url.pathname.match(/\/(?:api\/fn|\.netlify\/functions)\/([^/?#]+)/);
  return match?.[1]?.trim() ?? "";
}
async function dispatch(request) {
  const url = new URL(request.url);
  const fnName = resolveFunctionName(url);
  const targetHandler = HANDLERS[fnName];
  if (!targetHandler) {
    return new Response(
      JSON.stringify({
        error: "Requested API endpoint was not found.",
        code: "NOT_FOUND"
      }),
      {
        status: 404,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        }
      }
    );
  }
  try {
    const headers = {};
    request.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });
    const queryStringParameters = {};
    const multiValueQueryStringParameters = {};
    const cleanParams = new URLSearchParams();
    url.searchParams.forEach((value, key) => {
      if (key === "__fn") return;
      cleanParams.append(key, value);
      queryStringParameters[key] = value;
      if (!multiValueQueryStringParameters[key]) {
        multiValueQueryStringParameters[key] = [];
      }
      multiValueQueryStringParameters[key].push(value);
    });
    const method = request.method.toUpperCase();
    const rawBody = method === "GET" || method === "HEAD" || method === "OPTIONS" ? null : await request.text();
    const event = {
      rawUrl: request.url,
      rawQuery: cleanParams.toString(),
      path: url.pathname,
      httpMethod: method,
      headers,
      multiValueHeaders: {},
      queryStringParameters,
      multiValueQueryStringParameters,
      body: rawBody && rawBody.length > 0 ? rawBody : null,
      isBase64Encoded: false
    };
    const context = {
      callbackWaitsForEmptyEventLoop: false,
      functionName: fnName,
      functionVersion: "1",
      invokedFunctionArn: "",
      memoryLimitInMB: "2048",
      awsRequestId: "",
      logGroupName: "",
      logStreamName: "",
      getRemainingTimeInMillis: () => 29e4,
      done: () => void 0,
      fail: () => void 0,
      succeed: () => void 0
    };
    const result = await targetHandler(event, context);
    if (!result) {
      return new Response(null, { status: 204 });
    }
    const responseHeaders = new Headers();
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        if (v !== void 0) {
          responseHeaders.set(k, String(v));
        }
      }
    }
    if (result.isBase64Encoded && typeof result.body === "string") {
      const binary = Buffer.from(result.body, "base64");
      return new Response(new Uint8Array(binary), {
        status: result.statusCode || 200,
        headers: responseHeaders
      });
    }
    return new Response(result.body ?? "", {
      status: result.statusCode || 200,
      headers: responseHeaders
    });
  } catch (err) {
    console.error(`[Vercel API Dispatcher:${fnName}] Unhandled error:`, err);
    return new Response(
      JSON.stringify({
        error: "An unexpected server error occurred. Please try again later.",
        code: "INTERNAL_SERVER_ERROR"
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        }
      }
    );
  }
}
async function GET(request) {
  return dispatch(request);
}
async function POST(request) {
  return dispatch(request);
}
async function PUT(request) {
  return dispatch(request);
}
async function PATCH(request) {
  return dispatch(request);
}
async function DELETE(request) {
  return dispatch(request);
}
async function OPTIONS(request) {
  return dispatch(request);
}
export {
  DELETE,
  GET,
  OPTIONS,
  PATCH,
  POST,
  PUT
};
