import { cleanBuilderName, slugify } from '@/lib/seo';

export interface ShortlistItemInput {
  microsite_id: string;
  advisor_note: string;
  sort_order: number;
}

export const RESERVED_SHORTLIST_SLUGS = new Set([
  'insights',
  'residential',
  'commercial',
  'deal-desk',
  'about',
  'contact',
  'privacy',
  'terms',
  'dashboard',
  'shortlists',
  'auth',
  'login',
  'signup',
  'api',
  'admin',
  'projects',
  'project',
  'builder',
  'builders',
  'sitemap',
  'sitemap.xml',
  'robots.txt',
  '_next',
  'favicon.ico',
]);

export function slugifyClientName(value: string): string {
  return (value ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isValidShortlistSlugFormat(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

/**
 * Collects all existing builder slugs from microsite slugs and builder names so
 * client shortlists can never collide with builder routes on 11estates.com/<slug>.
 */
export function extractBlockedBuilderSlugs(
  microsites: Array<{ slug?: string | null; builderName?: string | null }>
): string[] {
  const blocked = new Set<string>();
  for (const m of microsites ?? []) {
    const rawSlug = (m?.slug ?? '').trim().toLowerCase();
    if (rawSlug) {
      const firstSegment = rawSlug.split('/')[0]?.trim();
      if (firstSegment) blocked.add(firstSegment);
    }
    const builderName = (m?.builderName ?? '').trim();
    if (builderName) {
      const cleaned = slugify(cleanBuilderName(builderName) || builderName);
      if (cleaned) blocked.add(cleaned);
      const rawBuilderSlug = slugify(builderName);
      if (rawBuilderSlug) blocked.add(rawBuilderSlug);
    }
  }
  return Array.from(blocked);
}

export function validateShortlistSlug(
  rawSlug: string,
  blockedBuilderSlugs: Iterable<string>
): { valid: boolean; normalized: string; error?: string } {
  const normalized = (rawSlug ?? '').trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'URL slug is required' };
  }
  if (!isValidShortlistSlugFormat(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Slug must contain only lowercase letters, numbers, and hyphens (e.g. mark-zuckerberg)',
    };
  }
  if (RESERVED_SHORTLIST_SLUGS.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: `"${normalized}" is a reserved route and cannot be used as a shortlist slug`,
    };
  }
  const builderSet = new Set(Array.from(blockedBuilderSlugs, (s) => s.toLowerCase()));
  if (builderSet.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: `"${normalized}" matches an existing builder slug and cannot be used`,
    };
  }
  return { valid: true, normalized };
}

export function normalizeShortlistItems(rawItems: unknown): ShortlistItemInput[] {
  if (!Array.isArray(rawItems)) return [];
  const seen = new Set<string>();
  const normalized: ShortlistItemInput[] = [];

  rawItems.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const micrositeId = typeof obj.microsite_id === 'string' ? obj.microsite_id.trim() : '';
    if (!micrositeId || seen.has(micrositeId)) return;
    seen.add(micrositeId);

    const advisorNote = typeof obj.advisor_note === 'string' ? obj.advisor_note.trim() : '';
    const sortOrder =
      typeof obj.sort_order === 'number' && Number.isFinite(obj.sort_order)
        ? obj.sort_order
        : index;

    normalized.push({
      microsite_id: micrositeId,
      advisor_note: advisorNote,
      sort_order: sortOrder,
    });
  });

  return normalized
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((item, idx) => ({
      microsite_id: item.microsite_id,
      advisor_note: item.advisor_note,
      sort_order: idx,
    }));
}
