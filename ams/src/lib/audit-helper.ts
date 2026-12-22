import { db } from '@/db';
import * as schema from '@/db/schema';
import { NextRequest } from 'next/server';
import { extractClientIp } from '@/lib/auth-helper';

export async function logAudit(
  action: string,
  userId: number | null,
  req: NextRequest,
  affectedRecord?: string
): Promise<void> {
  try {
    const ip = extractClientIp(req);
    const safeRecord = affectedRecord ? affectedRecord.slice(0, 255) : null;
    await db.insert(schema.auditLogs).values({
      action: action.slice(0, 255),
      userId,
      ipAddress: ip,
      affectedRecord: safeRecord,
    });
  } catch (err) {
    console.error('Audit logging failed:', err);
  }
}
