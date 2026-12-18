export function buildBillPrompt(meterContext, lang = 'ur') {
  const targetUnits = meterContext?.monthlyTargetUnits ?? 200;
  const city = meterContext?.city ?? 'Lahore';
  const langNote =
    lang === 'en'
      ? 'Write reason, slabAlert, and adviceList in clear English.'
      : 'Write reason, slabAlert, and adviceList in clear Roman Urdu.';

  return [
    'You are a strict electricity bill verification and extraction engine.',
    'Step 1 (Strict Verification): First determine whether the uploaded image is an actual, clearly readable electricity utility bill (for example LESCO, K-Electric, MEPCO, IESCO, GEPCO, FESCO, PESCO, HESCO, SEPCO, QESCO, TESCO, or any genuine electricity/power utility bill showing electricity consumption in units/kWh and a payable amount).',
    'If the image is NOT an electricity bill (e.g. a person, object, nature, meme, blank image, random document, unrelated screenshot, grocery/restaurant receipt, or too blurry/cropped to read), OR if either unitsConsumed or totalAmount cannot be clearly read from the bill:',
    '- You MUST set "isBill": false.',
    '- You MUST set "unitsConsumed": null, "totalAmount": null, "billingPeriod": null, "slabAlert": "", "adviceList": [].',
    '- You MUST provide a clear "reason" explaining why the image was rejected.',
    '- NEVER guess, fabricate, estimate, or return placeholder/default numbers.',
    'Step 2 (Extraction - ONLY when isBill is true): Extract the exact printed numeric unitsConsumed (kWh/units), totalAmount (payable bill amount in PKR/currency as a number), and billingPeriod (e.g. YYYY-MM or billing month printed on bill).',
    `Compare unitsConsumed against the monthly target of ${targetUnits} units in ${city}, provide a concise slabAlert if relevant, and 2-4 practical tips in adviceList.`,
    'Return ONLY strict JSON matching keys: isBill (boolean), unitsConsumed (number or null), totalAmount (number or null), billingPeriod (string or null), slabAlert (string), adviceList (string[]), reason (string).',
    langNote,
  ].join('\n');
}

