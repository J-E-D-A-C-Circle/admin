import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';

export async function GET(req: NextRequest) {
  try {
    const user = await getAuthUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ message: 'Not authenticated' }, { status: 401 });
    }
    return NextResponse.json({ user });
  } catch (err) {
    console.error('Auth me error:', err);
    return NextResponse.json({ message: 'Internal Server Error' }, { status: 500 });
  }
}
