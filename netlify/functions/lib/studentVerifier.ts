import type { StudentRosterEntry } from '../../../shared/types';
import {
  isValidVitRegistrationNumber,
  normalizeEmail,
  normalizeRegistrationNumber,
} from '../../../shared/validation';
import { getAdminDb } from './firebaseAdmin';

export interface IdentityVerificationResult {
  verified: boolean;
  registrationNumber: string;
  reason?:
    | 'INVALID_FORMAT'
    | 'NOT_FOUND_IN_ROSTER'
    | 'INACTIVE_ROSTER_RECORD'
    | 'EMAIL_MISMATCH'
    | 'ALREADY_LINKED_TO_ANOTHER_ACCOUNT';
  message: string;
}

/**
 * Modular interface for VIT student identity verification.
 * Currently backed by the NSS Admin-managed Firestore `studentRoster` collection.
 * Can be swapped or chained with an official VIT Student Directory API in the future.
 */
export interface StudentIdentityVerifier {
  verifyStudentOwnership(params: {
    uid: string;
    authenticatedEmail: string;
    registrationNumber: string;
  }): Promise<IdentityVerificationResult>;
}

export class FirestoreRosterVerifier implements StudentIdentityVerifier {
  async verifyStudentOwnership(params: {
    uid: string;
    authenticatedEmail: string;
    registrationNumber: string;
  }): Promise<IdentityVerificationResult> {
    const regNo = normalizeRegistrationNumber(params.registrationNumber);
    const authEmail = normalizeEmail(params.authenticatedEmail);

    if (!isValidVitRegistrationNumber(regNo)) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'INVALID_FORMAT',
        message:
          'Invalid VIT Registration Number format. Expected format like 23MID0283 or 24BCE1042.',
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
          'This registration number was not found in the authorized NSS student roster. Please contact your NSS coordinator.',
      };
    }

    const rosterEntry = rosterSnap.data() as StudentRosterEntry;

    if (rosterEntry.isActive === false) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'INACTIVE_ROSTER_RECORD',
        message:
          'This student roster record is currently inactive. Please contact your NSS coordinator.',
      };
    }

    const rosterEmail = normalizeEmail(rosterEntry.email || '');
    if (rosterEmail !== authEmail) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'EMAIL_MISMATCH',
        message:
          'Verification failed. The entered registration number does not match your authenticated VIT student email ID.',
      };
    }

    if (rosterEntry.linkedUid && rosterEntry.linkedUid !== params.uid) {
      return {
        verified: false,
        registrationNumber: regNo,
        reason: 'ALREADY_LINKED_TO_ANOTHER_ACCOUNT',
        message:
          'This registration number is already linked to another Google account. Please contact your NSS administrator.',
      };
    }

    return {
      verified: true,
      registrationNumber: regNo,
      message: 'Student identity verified against the authorized NSS roster.',
    };
  }
}

export function getStudentIdentityVerifier(): StudentIdentityVerifier {
  // Future hook: return new VitDirectoryApiVerifier() when official VIT API credentials exist.
  return new FirestoreRosterVerifier();
}
