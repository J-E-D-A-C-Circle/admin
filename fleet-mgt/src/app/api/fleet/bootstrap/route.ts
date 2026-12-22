import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { fetchBootstrapPayload } from '@/lib/ensureFleetSchema';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.response) return auth.response;

  try {
    const data = await fetchBootstrapPayload();
    return NextResponse.json(data);
  } catch (err) {
    console.error('Bootstrap error:', err);
    return NextResponse.json(
      { message: 'Failed to load fleet database records.' },
      { status: 500 }
    );
  }
}
