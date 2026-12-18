import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser } from '@/lib/auth';
import { createMeter, deleteMeter, listMeters } from '@/lib/storage';

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);

const schema = z.object({
  label: z.string().trim().min(1, 'Meter label is required'),
  meterNumber: z.string().trim().min(1, 'Meter number is required'),
  city: z.preprocess(emptyToUndefined, z.string().trim().optional()),
  monthlyTargetUnits: z.preprocess(emptyToUndefined, z.coerce.number().positive().optional()),
});

export async function GET(req) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const forceRetry = searchParams.get('retryDb') === '1';
    const { meters, storage } = await listMeters({ forceRetry });
    return NextResponse.json({ meters, storage });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load meters' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues?.[0]?.message || 'Invalid meter data' },
        { status: 400 }
      );
    }

    const { meter, storage } = await createMeter({
      label: parsed.data.label,
      meterNumber: parsed.data.meterNumber,
      city: parsed.data.city || 'Lahore',
      monthlyTargetUnits: parsed.data.monthlyTargetUnits || 200,
      userId: session.userId,
    });
    return NextResponse.json({ meter, storage }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to create meter' },
      { status: 500 }
    );
  }
}

export async function DELETE(req) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Invalid meter id' }, { status: 400 });
    }
    const { deleted, invalidId, storage } = await deleteMeter(id);
    if (invalidId) {
      return NextResponse.json({ error: 'Invalid meter id' }, { status: 400 });
    }
    if (!deleted) {
      return NextResponse.json({ error: 'Meter not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, storage });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to delete meter' },
      { status: 500 }
    );
  }
}


