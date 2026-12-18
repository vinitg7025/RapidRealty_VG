export const dynamic = 'force-dynamic';

import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { generateUniqueSlug } from '@/lib/seo-server';
import { revalidateMicrositePaths } from '@/lib/microsite-data';
import { parseCoordinateInput } from '@/lib/coordinates';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const microsite = await prisma.microsite.findUnique({
      where: { id: params.id },
      include: { createdBy: { select: { name: true, email: true } } },
    });

    if (!microsite) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    return NextResponse.json({ microsite });
  } catch (error: any) {
    console.error(error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const role = (session.user as any).role;
    const body = await request.json();

    const existing = await prisma.microsite.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (role !== 'ADMIN' && existing.createdById !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const builderName = body.builderName !== undefined ? body.builderName : existing.builderName;
    const projectName = body.projectName !== undefined ? body.projectName : existing.projectName;
    
    const calculatedSlug = await generateUniqueSlug(builderName, projectName, existing.id);

    // Check slug uniqueness if changed
    if (calculatedSlug !== existing.slug) {
      // Check reserved slug protection
      const RESERVED_BUILDER_SLUGS = [
        'commercial', 'residential', 'about', 'contact', 'insights',
        'api', 'admin', 'login', 'dashboard', 'projects', 'project',
        'builder', 'builders'
      ];
      const builderSlug = calculatedSlug.split('/')[0]?.toLowerCase();
      if (RESERVED_BUILDER_SLUGS.includes(builderSlug)) {
        return NextResponse.json(
          { error: 'The builder slug/name cannot be a reserved word (e.g. contact, about, api...)' },
          { status: 400 }
        );
      }

      // Handle redirect mapping if published
      if (existing.status === 'PUBLISHED') {
        const oldSlug = existing.slug;
        const newSlug = calculatedSlug;
        
        // 1. Create or update the redirect from oldSlug to newSlug
        await prisma.slugRedirect.upsert({
          where: { oldSlug },
          update: { newSlug },
          create: { oldSlug, newSlug }
        });

        // 2. Prevent redirect chains: find any existing redirects pointing to oldSlug and update their target to newSlug
        await prisma.slugRedirect.updateMany({
          where: { newSlug: oldSlug },
          data: { newSlug }
        });
      }
    }

    body.slug = calculatedSlug;


    const latParsed = parseCoordinateInput(body.latitude, 'latitude');
    const lngParsed = parseCoordinateInput(body.longitude, 'longitude');
    if (!latParsed.valid || !lngParsed.valid) {
      return NextResponse.json(
        { error: 'Latitude must be between -90 and 90, and Longitude must be between -180 and 180.' },
        { status: 400 }
      );
    }

    const updateData: any = {};
    const fields = ['slug', 'status', 'projectName', 'builderName', 'location', 'city',
      'possessionDate', 'projectDescription', 'reraNumber', 'projectType',
      'priceRangeMin', 'priceRangeMax', 'builderDescription', 'builderExperience',
      'builderProjects', 'builderTagline', 'builderArea', 'builderOngoing',
      'builderPerspective', 'masterPlanImage', 'builderLogoPath', 'brochurePath', 'legalInfo'];

    fields.forEach((f: string) => { if (body[f] !== undefined) updateData[f] = body[f]; });
    if (latParsed.provided) updateData.latitude = latParsed.value;
    if (lngParsed.provided) updateData.longitude = lngParsed.value;

    const jsonFields = ['projectHighlights', 'heroImages', 'galleryImages', 'pricingData',
      'connectivityData', 'amenities', 'floorPlans', 'faqs', 'reraQrCodes'];
    jsonFields.forEach((f: string) => { if (body[f] !== undefined) updateData[f] = JSON.stringify(body[f]); });

    console.log('PUT request body:', body);
    console.log('PUT updateData payload:', updateData);
    const microsite = await prisma.microsite.update({ where: { id: params.id }, data: updateData });
    revalidateMicrositePaths(microsite.slug, existing.slug);
    return NextResponse.json({ microsite });
  } catch (error: any) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to update' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const role = (session.user as any).role;

    const existing = await prisma.microsite.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (role !== 'ADMIN' && existing.createdById !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.microsite.delete({ where: { id: params.id } });
    revalidateTag('slug-redirects');
    revalidateMicrositePaths(existing.slug);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error(error);
    return NextResponse.json({ error: 'Failed to delete' }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const userId = (session.user as any).id;
    const role = (session.user as any).role;

    const existing = await prisma.microsite.findUnique({ where: { id: params.id } });
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (role !== 'ADMIN' && existing.createdById !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Generate a unique slug
    let baseSlug = existing.slug;
    let newSlug = `${baseSlug}-copy`;
    let counter = 1;
    while (true) {
      const slugExists = await prisma.microsite.findUnique({ where: { slug: newSlug } });
      if (!slugExists) break;
      newSlug = `${baseSlug}-copy-${counter}`;
      counter++;
    }

    const { id, slug, status, createdById, createdAt, updatedAt, ...rest } = existing;

    const duplicated = await prisma.microsite.create({
      data: {
        ...rest,
        slug: newSlug,
        status: 'DRAFT',
        createdById: userId,
        projectName: `${existing.projectName} (Copy)`,
      },
    });

    revalidateMicrositePaths(duplicated.slug);
    return NextResponse.json({ success: true, microsite: duplicated });
  } catch (error: any) {
    console.error('Failed to duplicate:', error);
    return NextResponse.json({ error: 'Failed to duplicate' }, { status: 500 });
  }
}
