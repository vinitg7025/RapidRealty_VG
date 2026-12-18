export const dynamic = 'force-dynamic';

import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  extractBlockedBuilderSlugs,
  normalizeShortlistItems,
  validateShortlistSlug,
} from '@/lib/shortlists';

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await prisma.clientShortlist.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Shortlist not found' }, { status: 404 });
    }

    const body = await request.json();
    const updateData: Record<string, any> = {};

    const hasClientName =
      typeof body?.client_name === 'string' || typeof body?.clientName === 'string';
    if (hasClientName) {
      const clientName = String(body.client_name ?? body.clientName).trim();
      if (!clientName) {
        return NextResponse.json({ error: 'Client name is required' }, { status: 400 });
      }
      updateData.clientName = clientName;
    }

    const hasIntroNote =
      typeof body?.intro_note === 'string' || typeof body?.introNote === 'string';
    if (hasIntroNote) {
      updateData.introNote = String(body.intro_note ?? body.introNote).trim();
    }

    if (typeof (body?.is_active ?? body?.isActive) === 'boolean') {
      updateData.isActive = Boolean(body?.is_active ?? body?.isActive);
    }

    const needsMicrosites = typeof body?.slug === 'string' || Array.isArray(body?.items);
    const microsites = needsMicrosites
      ? await prisma.microsite.findMany({
          select: { id: true, slug: true, builderName: true },
        })
      : [];

    if (typeof body?.slug === 'string') {
      const blockedBuilderSlugs = extractBlockedBuilderSlugs(microsites);
      const slugValidation = validateShortlistSlug(body.slug, blockedBuilderSlugs);
      if (!slugValidation.valid) {
        return NextResponse.json({ error: slugValidation.error }, { status: 400 });
      }

      const conflict = await prisma.clientShortlist.findUnique({
        where: { slug: slugValidation.normalized },
        select: { id: true },
      });
      if (conflict && conflict.id !== existing.id) {
        return NextResponse.json(
          { error: `Shortlist slug "${slugValidation.normalized}" is already in use` },
          { status: 409 }
        );
      }
      updateData.slug = slugValidation.normalized;
    }

    if (Array.isArray(body?.items)) {
      const validMicrositeIds = new Set(microsites.map((m) => m.id));
      updateData.items = normalizeShortlistItems(body.items).filter((item) =>
        validMicrositeIds.has(item.microsite_id)
      );
    }

    const shortlist = await prisma.clientShortlist.update({
      where: { id: params.id },
      data: updateData,
    });

    revalidateTag('shortlists');
    revalidateTag(`shortlist-${shortlist.slug}`);
    if (existing.slug !== shortlist.slug) {
      revalidateTag(`shortlist-${existing.slug}`);
    }

    return NextResponse.json({ shortlist });
  } catch (error) {
    console.error('PATCH /api/shortlists/[id] error:', error);
    return NextResponse.json({ error: 'Failed to update shortlist' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await prisma.clientShortlist.findUnique({
      where: { id: params.id },
      select: { id: true, slug: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Shortlist not found' }, { status: 404 });
    }

    await prisma.clientShortlist.delete({
      where: { id: params.id },
    });

    revalidateTag('shortlists');
    revalidateTag(`shortlist-${existing.slug}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/shortlists/[id] error:', error);
    return NextResponse.json({ error: 'Failed to delete shortlist' }, { status: 500 });
  }
}
