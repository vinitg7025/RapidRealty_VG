export interface ParsedCoordinateResult {
  provided: boolean;
  value: number | null;
  valid: boolean;
}

export function parseCoordinateInput(
  raw: unknown,
  kind: 'latitude' | 'longitude'
): ParsedCoordinateResult {
  if (raw === undefined) {
    return { provided: false, value: null, valid: true };
  }

  if (raw === null) {
    return { provided: true, value: null, valid: true };
  }

  if (typeof raw === 'string' && raw.trim() === '') {
    return { provided: true, value: null, valid: true };
  }

  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  const [min, max] = kind === 'latitude' ? [-90, 90] : [-180, 180];

  if (!Number.isFinite(num) || num < min || num > max) {
    return { provided: true, value: null, valid: false };
  }

  return { provided: true, value: num, valid: true };
}
