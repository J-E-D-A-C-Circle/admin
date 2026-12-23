import { NextRequest, NextResponse } from 'next/server';
import {
  verifyAuth,
  getUserEffectivePermissions,
  unauthorizedResponse,
} from '@/lib/auth-helper';

export async function GET(req: NextRequest) {
  try {
    const caller = await verifyAuth(req);
    if (!caller) return unauthorizedResponse();

    const { effective, overrides } = await getUserEffectivePermissions(caller.sub, caller.role);
    return NextResponse.json({
      userId: caller.sub,
      role: caller.role,
      permissions: effective,
      overrides,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('Fetch my permissions error:', err);
    return NextResponse.json({ message: 'Internal Server Error', error: message }, { status: 500 });
  }
}
