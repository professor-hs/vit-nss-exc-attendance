#!/usr/bin/env node
/**
 * Utility script to grant or revoke Firebase Custom Claims (admin: true, role: 'admin')
 * for an authorized NSS administrator account.
 *
 * Usage:
 *   FIREBASE_PROJECT_ID=... FIREBASE_CLIENT_EMAIL=... FIREBASE_PRIVATE_KEY="..." \
 *     node scripts/set-admin-claim.mjs grant nss.coordinator@vit.ac.in
 *
 *   node scripts/set-admin-claim.mjs revoke user@vitstudent.ac.in
 */

import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const [, , command, email] = process.argv;

if (!['grant', 'revoke'].includes(command) || !email) {
  console.error('Usage: node scripts/set-admin-claim.mjs <grant|revoke> <email>');
  process.exit(1);
}

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = (process.env.FIREBASE_PRIVATE_KEY ?? '')
  .replace(/^"|"$/g, '')
  .replace(/\\n/g, '\n');

if (!projectId || !clientEmail || !privateKey) {
  console.error(
    'Missing server credentials. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.'
  );
  process.exit(1);
}

initializeApp({
  credential: cert({ projectId, clientEmail, privateKey }),
});

const auth = getAuth();

async function run() {
  const user = await auth.getUserByEmail(email.trim().toLowerCase());
  if (command === 'grant') {
    await auth.setCustomUserClaims(user.uid, { admin: true, role: 'admin' });
    console.log(`Granted admin custom claims to ${user.email} (UID: ${user.uid}).`);
  } else {
    await auth.setCustomUserClaims(user.uid, { admin: false, role: 'student' });
    console.log(`Revoked admin custom claims for ${user.email} (UID: ${user.uid}).`);
  }
}

run().catch((err) => {
  console.error('Failed to update custom claims:', err);
  process.exit(1);
});
