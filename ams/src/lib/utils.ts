import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return 'N/A';
  const d = new Date(date);
  if (isNaN(d.getTime())) return 'N/A';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(date: string | Date | null | undefined): string {
  if (!date) return 'N/A';
  const d = new Date(date);
  if (isNaN(d.getTime())) return 'N/A';
  return d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return 'N/A';
  return `${formatDate(date)} ${formatTime(date)}`;
}

export function escapeHtml(str: string | null | undefined): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractAssetIdFromQr(decodedText: string): string | null {
  const trimmed = decodedText.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const match = url.pathname.match(/\/assets\/([^/?#]+)/i);
      if (match?.[1]) return decodeURIComponent(match[1]);
    }
  } catch {
    // Fallback to path/raw ID parsing
  }

  const pathMatch = trimmed.match(/\/assets\/([^/?#]+)/i);
  if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1]);

  return trimmed;
}

export function sanitizeCsvCell(val: unknown): string {
  const raw = val !== null && val !== undefined ? String(val) : '';
  const needsFormulaNeutralization = /^[=+\-@\t\r]/.test(raw);
  const safe = needsFormulaNeutralization ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function calcDepreciation(
  purchaseValueStr: string | number | null | undefined,
  acquisitionDate: string | Date,
  categoryName: string
) {
  if (purchaseValueStr === null || purchaseValueStr === undefined || purchaseValueStr === '') return null;
  const purchaseValue = typeof purchaseValueStr === 'number' ? purchaseValueStr : parseFloat(purchaseValueStr);
  if (isNaN(purchaseValue) || purchaseValue <= 0) return null;

  let ratePercent = 15; // General equipment default (Electrical, Security, Office, Communication, Inspection, etc.)
  const cat = (categoryName || '').trim().toLowerCase();
  if (cat.includes('vehicle') && !cat.includes('inspection')) {
    ratePercent = 20;
  } else if (
    cat === 'it equipment' ||
    cat.startsWith('it ') ||
    cat.includes('computer') ||
    cat.includes('technology') ||
    cat.includes('biometric')
  ) {
    ratePercent = 25;
  } else if (cat.includes('furniture')) {
    ratePercent = 10;
  } else if (cat.includes('building') || cat.includes('infrastructure')) {
    ratePercent = 5;
  }

  const acqMs = new Date(acquisitionDate).getTime();
  const yearsInService = isNaN(acqMs)
    ? 0
    : Math.max(0, (Date.now() - acqMs) / (1000 * 60 * 60 * 24 * 365.25));

  const rawDepreciation = purchaseValue * (ratePercent / 100) * yearsInService;
  const cappedDepreciation = Math.min(purchaseValue, rawDepreciation);
  const depreciationAmount = parseFloat(cappedDepreciation.toFixed(2));
  const bookValue = parseFloat(Math.max(0, purchaseValue - depreciationAmount).toFixed(2));
  const depreciatedPercent = purchaseValue > 0 ? parseFloat(((depreciationAmount / purchaseValue) * 100).toFixed(1)) : 0;

  return {
    purchaseValue: parseFloat(purchaseValue.toFixed(2)),
    yearsInService: parseFloat(yearsInService.toFixed(2)),
    ratePercent,
    depreciationAmount,
    bookValue,
    depreciatedPercent,
  };
}
