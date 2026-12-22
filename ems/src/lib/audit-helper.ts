import { db } from '@/db';
import * as schema from '@/db/schema';
import { NextRequest } from 'next/server';

function extractClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 45);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 45);
  return '0.0.0.0';
}

export async function logAudit(
  action: string,
  userId: number | null,
  req: NextRequest,
  affectedRecord?: string
): Promise<void> {
  try {
    const ip = extractClientIp(req);
    await db.insert(schema.auditLogs).values({
      action: action.slice(0, 100),
      userId,
      ipAddress: ip,
      affectedRecord: affectedRecord ? affectedRecord.slice(0, 255) : null,
    });
  } catch (err) {
    console.error('Audit logging failed:', err);
  }
}
