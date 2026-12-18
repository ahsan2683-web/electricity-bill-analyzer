export const SETTINGS_STORAGE_KEY = 'voltlens_settings_v1';

export const DISCO_OPTIONS = [
  { code: 'LESCO', city: 'Lahore' },
  { code: 'K-Electric', city: 'Karachi' },
  { code: 'IESCO', city: 'Islamabad' },
  { code: 'MEPCO', city: 'Multan' },
  { code: 'FESCO', city: 'Faisalabad' },
  { code: 'GEPCO', city: 'Gujranwala' },
  { code: 'PESCO', city: 'Peshawar' },
  { code: 'HESCO', city: 'Hyderabad' },
  { code: 'SEPCO', city: 'Sukkur' },
  { code: 'QESCO', city: 'Quetta' },
  { code: 'TESCO', city: 'Peshawar' },
];

export const COMPRESSION_PRESETS = {
  original: {
    id: 'original',
    label: 'Original (No Compression)',
    description: 'Full resolution image for maximum OCR detail',
    maxWidth: 0,
    quality: 1,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced (1600px, 80% JPEG)',
    description: 'Recommended — crisp bill text with smaller upload',
    maxWidth: 1600,
    quality: 0.8,
  },
  saver: {
    id: 'saver',
    label: 'Data Saver (1024px, 65% JPEG)',
    description: 'Fastest upload on slow mobile networks',
    maxWidth: 1024,
    quality: 0.65,
  },
};

export const DEFAULT_SETTINGS = {
  defaultLang: 'ur',
  compressionPreset: 'balanced',
  disco: 'LESCO',
  city: 'Lahore',
  monthlyUnitTarget: 200,
  spikeAlertPercent: 20,
  theme: 'light',
};

export function sanitizeSettings(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const target = Number(obj.monthlyUnitTarget);
  const spike = Number(obj.spikeAlertPercent);
  return {
    defaultLang: obj.defaultLang === 'en' ? 'en' : 'ur',
    compressionPreset: COMPRESSION_PRESETS[obj.compressionPreset]
      ? obj.compressionPreset
      : 'balanced',
    disco: typeof obj.disco === 'string' && obj.disco.trim() ? obj.disco.trim() : 'LESCO',
    city: typeof obj.city === 'string' && obj.city.trim() ? obj.city.trim() : 'Lahore',
    monthlyUnitTarget: Number.isFinite(target) && target > 0 ? Math.round(target) : 200,
    spikeAlertPercent:
      Number.isFinite(spike) && spike >= 5 && spike <= 300 ? Math.round(spike) : 20,
    theme: obj.theme === 'dark' ? 'dark' : 'light',
  };
}

export async function compressImageFile(file, presetId = 'balanced') {
  const preset = COMPRESSION_PRESETS[presetId] || COMPRESSION_PRESETS.balanced;

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Image read failed'));
    reader.readAsDataURL(file);
  });

  if (preset.id === 'original' || !preset.maxWidth) {
    const comma = dataUrl.indexOf(',');
    return {
      dataUrl,
      base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
      mimeType: file.type || 'image/jpeg',
      originalBytes: file.size,
      compressedBytes: file.size,
      presetId: preset.id,
    };
  }

  const img = await new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image format'));
    image.src = dataUrl;
  });

  const scale = img.width > preset.maxWidth ? preset.maxWidth / img.width : 1;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const comma = dataUrl.indexOf(',');
    return {
      dataUrl,
      base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
      mimeType: file.type || 'image/jpeg',
      originalBytes: file.size,
      compressedBytes: file.size,
      presetId: 'original',
    };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const outDataUrl = canvas.toDataURL('image/jpeg', preset.quality);
  const comma = outDataUrl.indexOf(',');
  const outBase64 = comma >= 0 ? outDataUrl.slice(comma + 1) : outDataUrl;
  const approxBytes = Math.round((outBase64.length * 3) / 4);

  return {
    dataUrl: outDataUrl,
    base64: outBase64,
    mimeType: 'image/jpeg',
    originalBytes: file.size,
    compressedBytes: approxBytes,
    presetId: preset.id,
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportBillsToCsv(bills, meters) {
  const meterMap = new Map(meters.map((m) => [m._id, m]));
  const headers = [
    'Billing Period',
    'Meter Label',
    'Meter Number',
    'City',
    'Units Consumed',
    'Total Amount (PKR)',
    'Source',
    'AI Verified',
    'Model',
    'Slab Alert',
    'Saved At',
  ];
  const rows = bills.map((b) => {
    const m = typeof b.meterId === 'object' && b.meterId ? b.meterId : meterMap.get(b.meterId);
    const isAi = b.aiVerified === true && b.source === 'gemini';
    return [
      b.billingPeriod || '',
      m?.label || '',
      m?.meterNumber || '',
      m?.city || '',
      b.unitsConsumed ?? 0,
      b.totalAmount ?? 0,
      isAi ? 'gemini' : 'manual',
      isAi ? 'true' : 'false',
      b.modelVersion || 'manual',
      b.slabAlert || '',
      b.createdAt || '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });
  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(`voltlens-bills-${stamp}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportDataToJson({ meters, bills, settings }) {
  const payload = {
    app: 'VoltLens',
    exportedAt: new Date().toISOString(),
    settings,
    meters,
    bills,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    `voltlens-export-${stamp}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;'
  );
}
