import type { AuditLogEntry } from '../../../shared/types';
import { getAdminDb } from './firebaseAdmin';

export interface RecordAuditParams {
  action: AuditLogEntry['action'];
  performedBy: string;
  performedByEmail?: string;
  eventId?: string | null;
  semesterId?: string | null;
  description: string;
  affectedRecords: number;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<void> {
  const db = getAdminDb();
  const docRef = db.collection('auditLogs').doc();
  const entry: AuditLogEntry = {
    logId: docRef.id,
    action: params.action,
    performedBy: params.performedBy,
    performedByEmail: params.performedByEmail,
    eventId: params.eventId ?? null,
    semesterId: params.semesterId ?? null,
    description: params.description,
    timestamp: new Date().toISOString(),
    affectedRecords: params.affectedRecords,
  };
  await docRef.set(entry);
}
