import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import * as s from '@/db/schema';
import { emsAuth, serverError } from '@/lib/ems-server';
import { RECEIPT_FILE_RE, resolveReceiptPath } from '@/lib/ems-dispatch-input';

type Ctx = { params: Promise<{ file: string }> };

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
};

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const a = emsAuth(req, (p) => p.canViewDispatches);
    if (a instanceof NextResponse) return a;

    const { file } = await params;
    if (!RECEIPT_FILE_RE.test(file)) {
      return NextResponse.json({ message: 'Invalid file name' }, { status: 400 });
    }

    const [owner] = await db
      .select({
        id: s.emsDispatches.id,
        stationId: s.emsDispatches.stationId,
        receiptMime: s.emsDispatches.receiptMime,
        receiptOriginalName: s.emsDispatches.receiptOriginalName,
      })
      .from(s.emsDispatches)
      .where(eq(s.emsDispatches.receiptFile, file))
      .limit(1);

    if (!owner || (a.stationScope !== null && owner.stationId !== a.stationScope)) {
      return NextResponse.json({ message: 'Receipt not found' }, { status: 404 });
    }

    const filePath = resolveReceiptPath(file);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ message: 'Receipt not found' }, { status: 404 });
    }

    const ext = path.extname(file).toLowerCase();
    const contentType = owner.receiptMime || MIME_BY_EXT[ext] || 'application/octet-stream';
    const safeName = (owner.receiptOriginalName || file).replace(/["\\\r\n;]/g, '_');
    const buffer = fs.readFileSync(filePath);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename="${safeName}"`,
      },
    });
  } catch (err) {
    return serverError(err, 'get receipt file');
  }
}
