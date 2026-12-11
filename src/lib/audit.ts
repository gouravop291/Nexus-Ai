import { db } from './db';
import type { AuditLog } from '../types';
import { generateId, getCurrentDateTimeString } from './utils';

export async function addAuditLog(log: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
  const auditLog: AuditLog = {
    ...log,
    id: generateId(),
    timestamp: getCurrentDateTimeString(),
  };
  await db.addAuditLog(auditLog);
}

export async function getAuditLogs(limit = 100): Promise<AuditLog[]> {
  const logs = await db.auditLogs();
  return logs.slice(0, limit);
}

export async function getAuditLogsByEntity(entityType: string, entityId: string): Promise<AuditLog[]> {
  const logs = await db.auditLogs();
  return logs.filter(l => l.entityType === entityType && l.entityId === entityId);
}