import { cache } from 'react';
import { revalidatePath, revalidateTag, unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/s3';

export const APPROVED_SECTIONS = ['pricing', 'floor-plans', 'master-plan', 'connectivity', 'amenities', 'builder', 'faq'];
export const RESERVED_SLUGS = ['dashboard', 'shortlists', 'auth', 'api', '_next', 'favicon.ico'];

const MICROSITE_CACHE_TTL_SECONDS = 3600;

const parseJsonField = (val: string | null | undefined, fallback: any = []) => {
  if (!val) return fallback;
  try { return JSON.parse(val); } catch { return fallback; }
};

function hydrateDates<T extends Record<string, any> | null>(row: T): T {
  if (!row) return row;
  return {
    ...row,
    ...(row.createdAt ? { createdAt: new Date(row.createdAt) } : {}),
    ...(row.updatedAt ? { updatedAt: new Date(row.updatedAt) } : {}),
  };
}

export async function getCachedMicrositeRow(fullSlug: string) {
  const fetchCached = unstable_cache(
    async () => {
      return prisma.microsite.findUnique({
        where: { slug: fullSlug },
      });
    },
    ['microsite-by-slug', fullSlug],
    {
      revalidate: MICROSITE_CACHE_TTL_SECONDS,
      tags: ['microsites', `microsite-${fullSlug}`],
    }
  );

  const row = await fetchCached();
  return hydrateDates(row);
}

export async function getCachedSlugRedirect(oldSlug: string) {
  const fetchCached = unstable_cache(
    async () => {
      return prisma.slugRedirect.findUnique({
        where: { oldSlug },
      });
    },
    ['slug-redirect-by-old-slug', oldSlug],
    {
      revalidate: MICROSITE_CACHE_TTL_SECONDS,
      tags: ['microsites', 'slug-redirects', `slug-redirect-${oldSlug}`],
    }
  );

  const row = await fetchCached();
  return hydrateDates(row);
}

export const getMicrositeBySlug = cache(async (fullSlug: string, isPreview: boolean = false) => {
  if (!fullSlug) return null;

  const microsite = isPreview
    ? await prisma.microsite.findUnique({ where: { slug: fullSlug } })
    : await getCachedMicrositeRow(fullSlug);

  if (!microsite) {
    // Check for redirect record if site is not found
    const redirectRecord = isPreview
      ? await prisma.slugRedirect.findUnique({ where: { oldSlug: fullSlug } })
      : await getCachedSlugRedirect(fullSlug);

    if (redirectRecord) {
      return { redirectUrl: redirectRecord.newSlug };
    }
    return null;
  }

  if (microsite.status !== 'PUBLISHED' && !isPreview) {
    return null;
  }

  // Parse raw JSON data fields
  const heroImagePaths = parseJsonField(microsite.heroImages);
  const galleryImagePaths = parseJsonField(microsite.galleryImages);
  const floorPlanPaths = parseJsonField(microsite.floorPlans);
  const reraQrCodesRaw = parseJsonField(microsite.reraQrCodes);

  const resolveUrls = async (paths: string[]) => {
    return Promise.all(
      (paths ?? []).filter((p: string) => !!p).map(async (p: string) => {
        try {
          return await getFileUrl(p, 'image/jpeg', true);
        } catch {
          return '';
        }
      })
    );
  };

  const [heroImageUrls, galleryImageUrls, floorPlanUrls] = await Promise.all([
    resolveUrls(heroImagePaths),
    resolveUrls(galleryImagePaths),
    resolveUrls(floorPlanPaths),
  ]);

  // Resolve RERA QR code image URLs
  const reraQrCodes = await Promise.all(
    (reraQrCodesRaw ?? []).map(async (item: any) => {
      let qrImageUrl = '';
      if (item?.qrImagePath) {
        try { qrImageUrl = await getFileUrl(item.qrImagePath, 'image/png', true); } catch {}
      }
      return { ...item, qrImageUrl };
    })
  );

  let masterPlanUrl = '';
  if (microsite.masterPlanImage) {
    try { masterPlanUrl = await getFileUrl(microsite.masterPlanImage, 'image/jpeg', true); } catch {}
  }

  let builderLogoUrl = '';
  if (microsite.builderLogoPath) {
    try { builderLogoUrl = await getFileUrl(microsite.builderLogoPath, 'image/png', true); } catch {}
  }

  let brochureUrl = '';
  if (microsite.brochurePath) {
    try { brochureUrl = await getFileUrl(microsite.brochurePath, 'application/pdf', true); } catch {}
  }

  // Resolve floor plan images within pricing data
  const pricingDataRaw = parseJsonField(microsite.pricingData);
  const pricingData = await Promise.all(
    (pricingDataRaw ?? []).map(async (item: any) => {
      let floorPlanImageUrl = '';
      if (item?.floorPlanImage) {
        try { floorPlanImageUrl = await getFileUrl(item.floorPlanImage, 'image/jpeg', true); } catch {}
      }
      return { ...item, floorPlanImageUrl };
    })
  );

  const { latitude: _latitude, longitude: _longitude, ...publicMicrosite } = microsite;

  return {
    ...publicMicrosite,
    heroImageUrls,
    galleryImageUrls,
    floorPlanUrls,
    masterPlanUrl,
    builderLogoUrl,
    brochureUrl,
    pricingData,
    connectivityData: parseJsonField(microsite.connectivityData),
    amenities: parseJsonField(microsite.amenities),
    faqs: parseJsonField(microsite.faqs),
    projectHighlights: parseJsonField(microsite.projectHighlights),
    reraQrCodes,
  };
});

export function revalidateMicrositePaths(slug: string, oldSlug?: string) {
  if (!slug) return;

  const revalidateSlug = (s: string) => {
    revalidatePath(`/${s}`);
    APPROVED_SECTIONS.forEach((section) => {
      revalidatePath(`/${s}/${section}`);
    });
  };

  try {
    revalidateTag('microsites');
    revalidateTag('sitemap');
    revalidateTag(`microsite-${slug}`);
    revalidateSlug(slug);

    if (oldSlug && oldSlug !== slug) {
      revalidateTag(`microsite-${oldSlug}`);
      revalidateTag('slug-redirects');
      revalidateTag(`slug-redirect-${oldSlug}`);
      revalidateSlug(oldSlug);
    }

    revalidatePath('/');
    revalidatePath('/sitemap.xml');
  } catch (err) {
    console.error('Error revalidating paths for slug:', slug, err);
  }
}
