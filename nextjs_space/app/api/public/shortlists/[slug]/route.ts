export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/s3';
import { buildProjectFactSheet } from '@/lib/seo';
import { normalizeShortlistItems } from '@/lib/shortlists';

const READ_ONLY_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'X-Robots-Tag': 'noindex, nofollow',
};

function parseJsonArray(raw: string | null | undefined): any[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function getCachedPublicShortlist(normalizedSlug: string) {
  const fetchCached = unstable_cache(
    async () => {
      const shortlist = await prisma.clientShortlist.findUnique({
        where: { slug: normalizedSlug },
      });

      if (!shortlist || !shortlist.isActive) {
        return null;
      }

      const orderedItems = normalizeShortlistItems(shortlist.items);
      const micrositeIds = orderedItems.map((item) => item.microsite_id);

      const microsites =
        micrositeIds.length > 0
          ? await prisma.microsite.findMany({
              where: {
                id: { in: micrositeIds },
                status: { not: 'ARCHIVED' },
              },
              select: {
                id: true,
                slug: true,
                projectName: true,
                builderName: true,
                location: true,
                city: true,
                priceRangeMin: true,
                priceRangeMax: true,
                heroImages: true,
                pricingData: true,
              },
            })
          : [];

      const micrositeById = new Map(microsites.map((m) => [m.id, m]));

      const properties = (
        await Promise.all(
          orderedItems.map(async (item) => {
            const m = micrositeById.get(item.microsite_id);
            if (!m) return null;

            const heroPaths = parseJsonArray(m.heroImages);
            let heroImage: string | null = null;
            if (heroPaths.length > 0 && typeof heroPaths[0] === 'string' && heroPaths[0].trim()) {
              try {
                heroImage = (await getFileUrl(heroPaths[0], 'image/jpeg', true)) || null;
              } catch {
                heroImage = null;
              }
            }

            const pricingData = parseJsonArray(m.pricingData);
            const factSheet = buildProjectFactSheet({
              builderName: m.builderName,
              location: m.location,
              city: m.city,
              priceRangeMin: m.priceRangeMin,
              priceRangeMax: m.priceRangeMax,
              pricingData,
            });

            const cleanSlug = m.slug.replace(/^\/+/, '');

            return {
              project_name: m.projectName,
              builder_name: m.builderName,
              microsite_url: `https://11estates.com/${cleanSlug}`,
              hero_image: heroImage,
              location: factSheet.microMarket,
              configuration:
                factSheet.configurations !== 'Available on Request'
                  ? factSheet.configurations
                  : null,
              price_range:
                factSheet.priceRange !== 'On Request' ? factSheet.priceRange : null,
              advisor_note: item.advisor_note,
            };
          })
        )
      ).filter(Boolean);

      return {
        client_name: shortlist.clientName,
        slug: shortlist.slug,
        intro_note: shortlist.introNote,
        properties,
      };
    },
    ['public-shortlist-by-slug', normalizedSlug],
    {
      revalidate: 3600,
      tags: ['microsites', 'shortlists', `shortlist-${normalizedSlug}`],
    }
  );

  return fetchCached();
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: READ_ONLY_HEADERS,
  });
}

export async function GET(
  _request: Request,
  { params }: { params: { slug: string } }
) {
  try {
    const normalizedSlug = (params?.slug ?? '').trim().toLowerCase();
    if (!normalizedSlug) {
      return NextResponse.json(
        { error: 'Shortlist not found' },
        { status: 404, headers: { ...READ_ONLY_HEADERS, 'Cache-Control': 'no-store' } }
      );
    }

    const payload = await getCachedPublicShortlist(normalizedSlug);

    if (!payload) {
      return NextResponse.json(
        { error: 'Shortlist not found' },
        { status: 404, headers: { ...READ_ONLY_HEADERS, 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        ...READ_ONLY_HEADERS,
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('GET /api/public/shortlists/[slug] error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch shortlist' },
      { status: 500, headers: { ...READ_ONLY_HEADERS, 'Cache-Control': 'no-store' } }
    );
  }
}
