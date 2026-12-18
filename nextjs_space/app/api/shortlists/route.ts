export const dynamic = 'force-dynamic';

import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/s3';
import {
  extractBlockedBuilderSlugs,
  normalizeShortlistItems,
  validateShortlistSlug,
} from '@/lib/shortlists';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const [shortlists, microsites] = await Promise.all([
      prisma.clientShortlist.findMany({
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.microsite.findMany({
        where: { status: { not: 'ARCHIVED' } },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          slug: true,
          status: true,
          projectName: true,
          builderName: true,
          location: true,
          city: true,
          priceRangeMin: true,
          priceRangeMax: true,
          heroImages: true,
          pricingData: true,
        },
      }),
    ]);

    const resolvedMicrosites = await Promise.all(
      microsites.map(async (m) => {
        let thumbnailUrl = '';
        try {
          const heroImages = JSON.parse(m.heroImages || '[]');
          if (Array.isArray(heroImages) && heroImages.length > 0 && heroImages[0]) {
            thumbnailUrl = await getFileUrl(heroImages[0], 'image/jpeg', true);
          }
        } catch {
          // ignore invalid JSON
        }
        return {
          id: m.id,
          slug: m.slug,
          status: m.status,
          projectName: m.projectName,
          builderName: m.builderName,
          location: m.location,
          city: m.city,
          priceRangeMin: m.priceRangeMin,
          priceRangeMax: m.priceRangeMax,
          thumbnailUrl,
        };
      })
    );

    const blockedBuilderSlugs = extractBlockedBuilderSlugs(microsites);

    return NextResponse.json({
      shortlists,
      microsites: resolvedMicrosites,
      blockedBuilderSlugs,
    });
  } catch (error) {
    console.error('GET /api/shortlists error:', error);
    return NextResponse.json({ error: 'Failed to load shortlists' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const rawClientName = body?.client_name ?? body?.clientName ?? '';
    const clientName = typeof rawClientName === 'string' ? rawClientName.trim() : '';
    const rawSlug = typeof body?.slug === 'string' ? body.slug : '';
    const rawIntroNote = body?.intro_note ?? body?.introNote ?? '';
    const introNote = typeof rawIntroNote === 'string' ? rawIntroNote.trim() : '';
    const isActive =
      typeof (body?.is_active ?? body?.isActive) === 'boolean'
        ? Boolean(body?.is_active ?? body?.isActive)
        : true;

    if (!clientName) {
      return NextResponse.json({ error: 'Client name is required' }, { status: 400 });
    }

    const microsites = await prisma.microsite.findMany({
      select: { id: true, slug: true, builderName: true },
    });
    const blockedBuilderSlugs = extractBlockedBuilderSlugs(microsites);

    const slugValidation = validateShortlistSlug(rawSlug, blockedBuilderSlugs);
    if (!slugValidation.valid) {
      return NextResponse.json({ error: slugValidation.error }, { status: 400 });
    }

    const existing = await prisma.clientShortlist.findUnique({
      where: { slug: slugValidation.normalized },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Shortlist slug "${slugValidation.normalized}" is already in use` },
        { status: 409 }
      );
    }

    const validMicrositeIds = new Set(microsites.map((m) => m.id));
    const normalizedItems = normalizeShortlistItems(body?.items).filter((item) =>
      validMicrositeIds.has(item.microsite_id)
    );

    const shortlist = await prisma.clientShortlist.create({
      data: {
        slug: slugValidation.normalized,
        clientName,
        introNote,
        items: normalizedItems as any,
        isActive,
      },
    });

    revalidateTag('shortlists');
    revalidateTag(`shortlist-${shortlist.slug}`);
    return NextResponse.json({ shortlist }, { status: 201 });
  } catch (error) {
    console.error('POST /api/shortlists error:', error);
    return NextResponse.json({ error: 'Failed to create shortlist' }, { status: 500 });
  }
}
