import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, unauthorizedResponse } from '@/lib/auth-helper';
import fs from 'fs';
import path from 'path';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

function resolveSafeFile(rootDir: string, segments: string[]): string | null {
  const resolvedRoot = path.resolve(rootDir);
  const candidate = path.resolve(resolvedRoot, ...segments);
  if (!candidate.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return candidate;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const caller = await verifyAuth(req);
  if (!caller) return unauthorizedResponse();

  const { path: segments } = await context.params;
  if (!segments || segments.length === 0) {
    return NextResponse.json({ message: 'File path is required' }, { status: 400 });
  }

  const primaryRoot = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  const legacyRoot = path.join(process.cwd(), 'public', 'uploads');

  const primaryPath = resolveSafeFile(primaryRoot, segments);
  const legacyPath = resolveSafeFile(legacyRoot, segments);

  if (!primaryPath || !legacyPath) {
    return NextResponse.json({ message: 'Invalid file path' }, { status: 400 });
  }

  let resolvedFile: string | null = null;
  if (fs.existsSync(primaryPath) && fs.statSync(primaryPath).isFile()) {
    resolvedFile = primaryPath;
  } else if (fs.existsSync(legacyPath) && fs.statSync(legacyPath).isFile()) {
    resolvedFile = legacyPath;
  }

  if (!resolvedFile) {
    return NextResponse.json({ message: 'File not found' }, { status: 404 });
  }

  const ext = path.extname(resolvedFile).toLowerCase();
  const contentType = MIME_MAP[ext] || 'application/octet-stream';
  const fileBuffer = fs.readFileSync(resolvedFile);

  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    },
  });
}
