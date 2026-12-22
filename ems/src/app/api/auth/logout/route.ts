import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-helper';
import { logAudit } from '@/lib/audit-helper';

export async function POST(req: NextRequest) {
  const user = verifyAuth(req);
  if (user) {
    await logAudit('User Logout', user.sub, req, `EMS Portal (${user.username})`);
  }

  const response = NextResponse.json({ success: true, message: 'Signed out successfully' });
  response.cookies.set('ems_token', '', {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  response.cookies.set('dams_token', '', {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
