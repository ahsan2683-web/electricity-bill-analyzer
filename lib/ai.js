import { buildBillPrompt } from './prompts';

export class AIAnalysisError extends Error {
  constructor(message, { statusCode = 502, httpStatus = null } = {}) {
    super(message);
    this.name = 'AIAnalysisError';
    this.statusCode = statusCode;
    this.httpStatus = httpStatus;
  }
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    isBill: { type: 'BOOLEAN' },
    unitsConsumed: { type: 'NUMBER', nullable: true },
    totalAmount: { type: 'NUMBER', nullable: true },
    billingPeriod: { type: 'STRING', nullable: true },
    slabAlert: { type: 'STRING' },
    adviceList: { type: 'ARRAY', items: { type: 'STRING' } },
    reason: { type: 'STRING' },
  },
  required: [
    'isBill',
    'unitsConsumed',
    'totalAmount',
    'billingPeriod',
    'slabAlert',
    'adviceList',
    'reason',
  ],
};

function parseStrictNumber(val) {
  if (val === undefined || val === null || val === '' || typeof val === 'boolean') {
    return null;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 ? val : null;
  }
  if (typeof val === 'string') {
    const cleaned = val
      .replace(/,/g, '')
      .replace(/(?:rs\.?|pkr|kwh|units?)/gi, '')
      .trim();
    if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned)) {
      return null;
    }
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  return null;
}

export async function analyzeBillWithAI({ imageBase64, mimeType, meterContext, lang = 'ur' }) {
  const apiKey = process.env.AI_API_KEY?.trim();
  const model = (process.env.AI_MODEL || 'gemini-3.5-flash-lite').trim();

  if (!apiKey) {
    throw new AIAnalysisError('AI_API_KEY is missing in .env.local', {
      statusCode: 503,
      httpStatus: null,
    });
  }

  if (!imageBase64 || typeof imageBase64 !== 'string' || imageBase64.trim().length < 20) {
    return {
      isBill: false,
      aiVerified: false,
      source: 'gemini',
      modelVersion: model,
      httpStatus: null,
      error:
        lang === 'en'
          ? 'Uploaded image data is empty or invalid. Please upload a clear electricity bill photo.'
          : 'Uploaded image data khali ya invalid hai. Meherbani kar ke clear bijli ke bill ki photo upload karein.',
      parsed: null,
    };
  }

  const prompt = buildBillPrompt(meterContext, lang);
  const url =
    'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(model) +
    ':generateContent';

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              { inlineData: { mimeType: mimeType || 'image/jpeg', data: imageBase64 } },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      }),
    });
  } catch (err) {
    throw new AIAnalysisError(
      `Gemini API request failed: ${err?.message || 'Network error'}`,
      { statusCode: 502, httpStatus: null }
    );
  }

  const rawBody = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawBody);
  } catch {
    json = null;
  }

  if (res.status !== 200) {
    const apiMsg = json?.error?.message || rawBody.slice(0, 200) || `HTTP ${res.status}`;
    throw new AIAnalysisError(`Gemini API error (${res.status}): ${apiMsg}`, {
      statusCode: res.status === 429 ? 429 : 502,
      httpStatus: res.status,
    });
  }

  if (!json || !Array.isArray(json.candidates) || json.candidates.length === 0) {
    const blockReason = json?.promptFeedback?.blockReason;
    throw new AIAnalysisError(
      blockReason
        ? `Gemini vision response blocked (${blockReason})`
        : 'Gemini API returned empty vision response',
      { statusCode: 502, httpStatus: res.status }
    );
  }

  const parts = json.candidates[0]?.content?.parts || [];
  const textPart = parts.find((p) => !p?.thought && typeof p?.text === 'string') || parts[0];
  const rawText = typeof textPart?.text === 'string' ? textPart.text : '';
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    throw new AIAnalysisError('Gemini API returned empty text in vision response', {
      statusCode: 502,
      httpStatus: res.status,
    });
  }

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new AIAnalysisError('Gemini API returned invalid JSON response', {
      statusCode: 502,
      httpStatus: res.status,
    });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AIAnalysisError('Gemini API returned unexpected JSON structure', {
      statusCode: 502,
      httpStatus: res.status,
    });
  }

  const isBill = parsed.isBill === true;
  const unitsConsumed = parseStrictNumber(parsed.unitsConsumed);
  const totalAmount = parseStrictNumber(parsed.totalAmount);
  const billingPeriod =
    typeof parsed.billingPeriod === 'string' && parsed.billingPeriod.trim()
      ? parsed.billingPeriod.trim()
      : null;
  const reason = typeof parsed.reason === 'string' ? parsed.reason.trim() : '';

  const hasReadableValues =
    unitsConsumed !== null &&
    totalAmount !== null &&
    (unitsConsumed > 0 || totalAmount > 0);

  if (!isBill || !hasReadableValues) {
    const fallbackReason =
      lang === 'en'
        ? !isBill
          ? 'The uploaded image is not a valid electricity bill. Please upload a clear photo of an electricity bill.'
          : 'Units consumed or total payable amount could not be clearly read from this image. Please upload a clearer electricity bill photo.'
        : !isBill
        ? 'Uploaded image bijli ka bill nahi hai. Meherbani kar ke asli bijli ke bill ki clear photo upload karein.'
        : 'Is image se units ya total bill amount wazeh (clear) parha nahi ja saka. Meherbani kar ke clear bijli ke bill ki photo upload karein.';

    return {
      isBill: false,
      aiVerified: false,
      source: 'gemini',
      modelVersion: model,
      httpStatus: res.status,
      error: reason || fallbackReason,
      parsed: null,
    };
  }

  return {
    isBill: true,
    aiVerified: true,
    source: 'gemini',
    modelVersion: model,
    httpStatus: res.status,
    error: null,
    parsed: {
      isBill: true,
      unitsConsumed,
      totalAmount,
      billingPeriod,
      slabAlert: typeof parsed.slabAlert === 'string' ? parsed.slabAlert.trim() : '',
      adviceList: Array.isArray(parsed.adviceList)
        ? parsed.adviceList.map((item) => String(item).trim()).filter(Boolean)
        : [],
      reason: '',
    },
  };
}


