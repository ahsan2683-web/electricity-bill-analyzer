import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth';
import { getStats } from '@/lib/storage';

export async function GET(req) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const forceRetry = searchParams.get('retryDb') === '1';
    const data = await getStats({ forceRetry });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load stats' },
      { status: 500 }
    );
  }
}



