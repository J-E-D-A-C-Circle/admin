import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { emsAuth, getScopedDispatch, serverError } from '@/lib/ems-server';
import { RECEIPT_FILE_RE, resolveReceiptPath } from '@/lib/ems-dispatch-input';

type Ctx = { params: Promise<{ id: string }> };

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
};

function sanitizeDownloadName(name: string, fallback: string): string {
  const cleaned = name.replace(/["\\\r\n;]/g, '_').trim();
  return cleaned || fallback;
}

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const a = emsAuth(req, (p) => p.canViewDispatches);
    if (a instanceof NextResponse) return a;

    const { id } = await params;
    const dispatchId = Number(id);
    if (!Number.isInteger(dispatchId) || dispatchId <= 0) {
      return NextResponse.json({ message: 'Invalid dispatch ID' }, { status: 400 });
    }

    const row = await getScopedDispatch(dispatchId, a.stationScope);
    if (!row) {
      return NextResponse.json({ message: 'Dispatch record not found or outside office scope' }, { status: 404 });
    }

    if (!row.receiptFile || !RECEIPT_FILE_RE.test(row.receiptFile)) {
      return NextResponse.json({ message: 'No receipt voucher attached to this dispatch' }, { status: 404 });
    }

    const filePath = resolveReceiptPath(row.receiptFile);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ message: 'Receipt voucher file is missing from storage' }, { status: 404 });
    }

    const ext = path.extname(row.receiptFile).toLowerCase();
    const contentType = row.receiptMime || MIME_BY_EXT[ext] || 'application/octet-stream';
    const safeFileName = sanitizeDownloadName(
      row.receiptOriginalName || `${row.emsTrackingNumber}_receipt${ext}`,
      `receipt${ext}`
    );

    const buffer = fs.readFileSync(filePath);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename="${safeFileName}"`,
        'X-Receipt-Filename': safeFileName,
      },
    });
  } catch (err) {
    return serverError(err, 'stream dispatch receipt');
  }
}
