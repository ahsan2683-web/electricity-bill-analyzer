import { NextResponse } from 'next/server';
import { z } from 'zod';
import { AIAnalysisError, analyzeBillWithAI } from '@/lib/ai';
import { getSessionUser } from '@/lib/auth';
import {
  createBill,
  deleteBill,
  getMeterById,
  listBills,
  recordAiRejection,
} from '@/lib/storage';

const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);

const schema = z.object({
  meterId: z.string().trim().min(1, 'Please select a meter'),
  billingPeriod: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
  unitsConsumed: z.preprocess(emptyToUndefined, z.coerce.number().nonnegative().optional()),
  totalAmount: z.preprocess(emptyToUndefined, z.coerce.number().nonnegative().optional()),
  imageBase64: z.preprocess(emptyToUndefined, z.string().optional()),
  mimeType: z.preprocess(emptyToUndefined, z.string().optional()),
  lang: z.enum(['ur', 'en']).optional(),
});

export async function GET(req) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    const { searchParams } = new URL(req.url);
    const forceRetry = searchParams.get('retryDb') === '1';
    const { bills, storage } = await listBills({ forceRetry });
    return NextResponse.json({ bills, storage });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load bills' },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json(
        { ok: false, isBill: false, aiVerified: false, error: 'Authentication required' },
        { status: 401 }
      );
    }
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          isBill: false,
          aiVerified: false,
          error: parsed.error.issues?.[0]?.message || 'Invalid bill data',
        },
        { status: 400 }
      );
    }

    const { meter, invalidId } = await getMeterById(parsed.data.meterId);
    if (invalidId) {
      return NextResponse.json(
        { ok: false, isBill: false, aiVerified: false, error: 'Invalid meter ID' },
        { status: 400 }
      );
    }
    if (!meter) {
      return NextResponse.json(
        { ok: false, isBill: false, aiVerified: false, error: 'Meter not found' },
        { status: 404 }
      );
    }

    const defaultPeriod = parsed.data.billingPeriod || new Date().toISOString().slice(0, 7);

    // Path 1: Image uploaded -> strict Gemini vision verification & extraction (no silent fallback)
    if (parsed.data.imageBase64) {
      const cleanBase64 = parsed.data.imageBase64.replace(/^data:[^;]+;base64,/, '');

      let ai;
      try {
        ai = await analyzeBillWithAI({
          imageBase64: cleanBase64,
          mimeType: parsed.data.mimeType,
          meterContext: meter,
          lang: parsed.data.lang || 'ur',
        });
      } catch (err) {
        const statusCode = err instanceof AIAnalysisError ? err.statusCode : 502;
        const httpStatus = err instanceof AIAnalysisError ? err.httpStatus : null;
        await recordAiRejection({
          userId: session?.userId || null,
          meterId: String(meter._id),
          reason: err?.message || 'Gemini AI bill analysis failed',
          httpStatus,
        }).catch(() => {});
        return NextResponse.json(
          {
            ok: false,
            isBill: false,
            aiVerified: false,
            source: 'gemini',
            httpStatus,
            error: err?.message || 'Gemini AI bill analysis failed',
          },
          { status: statusCode }
        );
      }

      if (
        ai.isBill !== true ||
        ai.aiVerified !== true ||
        ai.source !== 'gemini' ||
        ai.httpStatus !== 200 ||
        !ai.parsed
      ) {
        const rejectionReason =
          ai.error ||
          'Uploaded image bijli ka valid bill nahi hai ya units/amount clear nahi hain.';
        await recordAiRejection({
          userId: session?.userId || null,
          meterId: String(meter._id),
          reason: rejectionReason,
          modelVersion: ai.modelVersion || '',
          httpStatus: 422,
        }).catch(() => {});
        return NextResponse.json(
          {
            ok: false,
            isBill: false,
            aiVerified: false,
            source: 'gemini',
            modelVersion: ai.modelVersion,
            error: rejectionReason,
          },
          { status: 422 }
        );
      }

      const { bill, storage } = await createBill({
        meterId: meter._id,
        userId: session?.userId || null,
        unitsConsumed: ai.parsed.unitsConsumed,
        billingPeriod: ai.parsed.billingPeriod || defaultPeriod,
        totalAmount: ai.parsed.totalAmount,
        slabAlert: ai.parsed.slabAlert,
        adviceList: ai.parsed.adviceList,
        modelVersion: ai.modelVersion,
        aiVerified: true,
        source: 'gemini',
      });

      return NextResponse.json(
        {
          ok: true,
          isBill: true,
          aiVerified: true,
          source: 'gemini',
          bill,
          storage,
        },
        { status: 201 }
      );
    }

    // Path 2: Manual entry (no image uploaded)
    if (parsed.data.unitsConsumed === undefined && parsed.data.totalAmount === undefined) {
      return NextResponse.json(
        {
          ok: false,
          isBill: false,
          aiVerified: false,
          source: 'manual',
          error: 'Please upload an electricity bill image or enter units and total amount manually.',
        },
        { status: 400 }
      );
    }

    const { bill, storage } = await createBill({
      meterId: meter._id,
      userId: session?.userId || null,
      unitsConsumed: parsed.data.unitsConsumed ?? 0,
      billingPeriod: defaultPeriod,
      totalAmount: parsed.data.totalAmount ?? 0,
      slabAlert: '',
      adviceList: [],
      modelVersion: 'manual',
      aiVerified: false,
      source: 'manual',
    });

    return NextResponse.json(
      {
        ok: true,
        isBill: true,
        aiVerified: false,
        source: 'manual',
        bill,
        storage,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        isBill: false,
        aiVerified: false,
        error: err?.message || 'Failed to save bill',
      },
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
      return NextResponse.json({ error: 'Invalid bill id' }, { status: 400 });
    }
    const { deleted, invalidId, storage } = await deleteBill(id);
    if (invalidId) {
      return NextResponse.json({ error: 'Invalid bill id' }, { status: 400 });
    }
    if (!deleted) {
      return NextResponse.json({ error: 'Bill not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, storage });
  } catch (err) {
    return NextResponse.json(
      { error: err?.message || 'Failed to delete bill' },
      { status: 500 }
    );
  }
}


