import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth';
import { getAdminOverview, updateUserRole } from '@/lib/storage';

const patchSchema = z.object({
  userId: z.string().trim().min(1),
  role: z.enum(['user', 'admin']),
});

async function requireAdmin() {
  const session = await getSessionUser();
  if (!session) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Sign in required to access VoltLens Admin.' },
        { status: 401 }
      ),
    };
  }
  if (session.role !== 'admin') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Admin role required to access this view.' },
        { status: 403 }
      ),
    };
  }
  return { session };
}

export async function GET() {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const overview = await getAdminOverview();
    return NextResponse.json(overview);
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load admin overview' },
      { status: 500 }
    );
  }
}

export async function PATCH(req) {
  const { errorResponse } = await requireAdmin();
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid role update request' }, { status: 400 });
    }

    const { user, invalidId } = await updateUserRole(parsed.data.userId, parsed.data.role);
    if (invalidId) {
      return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
    }
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, user });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update role' },
      { status: 500 }
    );
  }
}
