import { NextRequest, NextResponse } from 'next/server';

const JWT_SECRET =
  process.env.JWT_SECRET || 'super-secure-dvla-fleet-jwt-secret-key-2026';

const PUBLIC_API_PATHS = ['/api/auth/login', '/api/auth/logout', '/api/health'];

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function verifyJwtEdge(token: string): Promise<boolean> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [headerB64, payloadB64, sigB64] = parts;

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(JWT_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const data = encoder.encode(`${headerB64}.${payloadB64}`);
    const sigBytes = base64UrlToUint8Array(sigB64);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;

    const valid = await crypto.subtle.verify('HMAC', key, sigBuffer, data);
    if (!valid) return false;

    const payloadBytes = base64UrlToUint8Array(payloadB64);
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      exp?: number;
      sub?: unknown;
    };
    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
      return false;
    }
    return payload.sub !== undefined && payload.sub !== null;
  } catch {
    return false;
  }
}

function getToken(req: NextRequest): string | null {
  const cookieToken = req.cookies.get('fleet_token')?.value;
  if (cookieToken) return cookieToken;
  const auth = req.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return null;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Skip static assets and Next internals
  if (
    pathname.startsWith('/_next/') ||
    pathname === '/favicon.ico' ||
    /\.(png|jpg|jpeg|svg|gif|ico|webp|css|js|woff2?)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  // Public API endpoints
  if (PUBLIC_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  const token = getToken(req);
  const isAuthenticated = token ? await verifyJwtEdge(token) : false;

  // Redirect already-authenticated users away from /login
  if (pathname === '/login') {
    if (isAuthenticated) {
      return NextResponse.redirect(new URL('/', req.url));
    }
    return NextResponse.next();
  }

  // Protect API routes
  if (pathname.startsWith('/api/')) {
    if (!isAuthenticated) {
      return NextResponse.json(
        { message: 'Unauthorized. Please sign in.' },
        { status: 401 }
      );
    }
    return NextResponse.next();
  }

  // Protect application pages
  if (!isAuthenticated) {
    const loginUrl = new URL('/login', req.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
