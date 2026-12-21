export interface AssetIdFormatInput {
  stationCode?: string | null;
  stationName?: string | null;
  categoryCode?: string | null;
  categoryName?: string | null;
  subcategoryCode?: string | null;
  subcategoryName?: string | null;
  acquisitionDate?: Date | string | null;
}

function normalizeSegment(value: string | null | undefined, fallback: string): string {
  const cleaned = (value ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function deriveCodeFromName(name: string | null | undefined, fallback: string): string {
  const cleaned = (name ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  return cleaned.slice(0, 3) || fallback;
}

function getTwoDigitYear(acquisitionDate?: Date | string | null): string {
  const parsed = acquisitionDate ? new Date(acquisitionDate) : new Date();
  const year = Number.isNaN(parsed.getTime())
    ? new Date().getFullYear()
    : parsed.getFullYear();
  return String(year).slice(-2).padStart(2, '0');
}

export function formatAssetIdParts(params: AssetIdFormatInput): {
  prefix: string;
  yearPart: string;
  pattern: string;
} {
  const rawStationPart = normalizeSegment(
    params.stationCode,
    deriveCodeFromName(params.stationName, 'STN'),
  );
  const stationPart = rawStationPart === 'HQ-CAN' ? 'HQ' : rawStationPart;
  const categoryPart = normalizeSegment(
    params.categoryCode,
    deriveCodeFromName(params.categoryName, 'CAT'),
  );
  const assetTypePart = normalizeSegment(
    params.subcategoryCode,
    deriveCodeFromName(params.subcategoryName, 'AST'),
  );
  const yearPart = getTwoDigitYear(params.acquisitionDate);

  const prefix = `DVLA/${stationPart}/${categoryPart}/${assetTypePart}/`;
  return {
    prefix,
    yearPart,
    pattern: `${prefix}%/${yearPart}`,
  };
}

export function computeNextAssetId(
  existingAssetIds: string[],
  prefix: string,
  yearPart: string,
): string {
  let maxSeq = 0;
  for (const assetId of existingAssetIds) {
    if (!assetId.startsWith(prefix) || !assetId.endsWith(`/${yearPart}`)) {
      continue;
    }
    const middle = assetId.slice(prefix.length, assetId.length - yearPart.length - 1);
    if (/^\d+$/.test(middle)) {
      const seq = Number.parseInt(middle, 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(3, '0');
  return `${prefix}${nextSeq}/${yearPart}`;
}

export function decodeAssetIdParam(raw: string | null | undefined): string {
  let value = (raw ?? '').trim();
  for (let i = 0; i < 2; i++) {
    if (!/%[0-9A-Fa-f]{2}/.test(value)) break;
    try {
      const decoded = decodeURIComponent(value);
      if (decoded === value) break;
      value = decoded;
    } catch {
      break;
    }
  }
  return value;
}

export function extractAssetIdFromQr(decodedText: string): string | null {
  const trimmed = decodedText.trim();
  if (!trimmed) return null;

  const cleanCaptured = (raw: string) =>
    decodeAssetIdParam(raw.replace(/\/label\/?$/i, '').replace(/\/+$/, ''));

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/assets\/([^?#]+)/i);
      if (match?.[1]) return cleanCaptured(match[1]);
    }
  } catch {
    // Fallback to path/raw ID parsing
  }

  const pathMatch = trimmed.match(/\/assets\/([^?#]+)/i);
  if (pathMatch?.[1]) return cleanCaptured(pathMatch[1]);

  return decodeAssetIdParam(trimmed);
}
