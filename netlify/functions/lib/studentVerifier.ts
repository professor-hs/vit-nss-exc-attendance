import type { StudentRosterEntry } from '../../../shared/types';
import {
  isValidVitRegistrationNumber,
  isValidVitStudentEmail,
  normalizeEmail,
  normalizeRegistrationNumber,
} from '../../../shared/validation';
import { getAdminDb } from './firebaseAdmin';

export interface IdentityVerificationResult {
  verified: boolean;
  registrationNumber: string;
  reason?: 'INVALID_FORMAT' | 'NOT_FOUND_IN_ROSTER' | 'INACTIVE_ROSTER_RECORD' | 'EMAIL_MISMATCH';
  message: string;
}

export interface StudentIdentityVerifier {
  verifyStudentOwnership(params: {
    uid: string;
    authenticatedEmail: string;
    registrationNumber: string;
    isAdmin?: boolean;
  }): Promise<IdentityVerificationResult>;
}

/**
 * Verifies that the entered registration number is a valid, active student
 * in the NSS EXC student database (`studentRoster`).
 * Allows any verified `@vitstudent.ac.in` or `@vit.ac.in` Google account
 * to check any student's EXC credit hours without 1-email-to-1-regNo lock.
 */
export class FirestoreRosterVerifier implements StudentIdentityVerifier {
  async verifyStudentOwnership(params: {
    uid: string;
    authenticatedEmail: string;
    registrationNumber: string;
    isAdmin?: boolean;
  }): Promise<IdentityVerificationResult> {
    const regNo = normalizeRegistrationNumber(params.registrationNumber);
    const authEmail = normalizeEmail(params.authenticatedEmail);

    if (!isValidVitRegistrationNumber(regNo)) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'INVALID_FORMAT',
        message:
          'Invalid VIT Registration Number format. Expected format like 23MID0283 or 25BBA0017.',
      };
    }

    if (!params.isAdmin && !isValidVitStudentEmail(authEmail)) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'EMAIL_MISMATCH',
        message:
          'Only official @vitstudent.ac.in or @vit.ac.in Google accounts may access student records.',
      };
    }

    const db = getAdminDb();
    const rosterSnap = await db.collection('studentRoster').doc(regNo).get();

    if (!rosterSnap.exists) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'NOT_FOUND_IN_ROSTER',
        message:
          'This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.',
      };
    }

    const rosterEntry = rosterSnap.data() as StudentRosterEntry;

    if (rosterEntry.isActive === false) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'INACTIVE_ROSTER_RECORD',
        message:
          'This student roster record is currently inactive. Please contact your NSS Student coordinator.',
      };
    }

    return {
      verified: true,
      registrationNumber: regNo,
      message: 'Student found in the NSS EXC student database.',
    };
  }
}

export function getStudentIdentityVerifier(): StudentIdentityVerifier {
  return new FirestoreRosterVerifier();
}
