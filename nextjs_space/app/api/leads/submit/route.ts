export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendLeadNotificationEmail } from '@/lib/email';

// Public route - no auth needed for lead submission
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      micrositeId,
      micrositeSlug,
      name,
      phone,
      email,
      message,
      projectName,
      builderName,
      micrositeUrl,
      isPreview,
    } = body ?? {};

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const trimmedPhone = typeof phone === 'string' ? phone.trim() : '';
    const trimmedEmail = typeof email === 'string' ? email.trim() : '';
    const trimmedMessage = typeof message === 'string' ? message.trim() : '';

    if ((!micrositeId && !micrositeSlug) || !trimmedName || !trimmedPhone) {
      return NextResponse.json({ error: 'Name and phone are required' }, { status: 400 });
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 });
    }

    const microsite = micrositeId
      ? await prisma.microsite.findUnique({ where: { id: micrositeId } })
      : await prisma.microsite.findUnique({ where: { slug: micrositeSlug } });

    if (!microsite || (microsite.status !== 'PUBLISHED' && !isPreview)) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const lead = await prisma.lead.create({
      data: {
        micrositeId: microsite.id,
        name: trimmedName,
        phone: trimmedPhone,
        email: trimmedEmail,
        message: trimmedMessage,
        source: 'inquiry_form',
      },
    });

    const resolvedProjectName = microsite.projectName || (typeof projectName === 'string' ? projectName.trim() : '');
    const resolvedBuilderName = microsite.builderName || (typeof builderName === 'string' ? builderName.trim() : '');
    const resolvedSlug = microsite.slug || (typeof micrositeSlug === 'string' ? micrositeSlug.trim() : '');
    const resolvedUrl =
      typeof micrositeUrl === 'string' && micrositeUrl.trim()
        ? micrositeUrl.trim()
        : `https://www.11estates.com/${resolvedSlug}`;

    const emailResult = await sendLeadNotificationEmail({
      leadId: lead.id,
      name: trimmedName,
      phone: trimmedPhone,
      email: trimmedEmail,
      message: trimmedMessage,
      projectName: resolvedProjectName,
      builderName: resolvedBuilderName,
      location: microsite.location,
      city: microsite.city,
      micrositeSlug: resolvedSlug,
      micrositeUrl: resolvedUrl,
      submittedAt: lead.createdAt,
    });

    if (!emailResult.sent) {
      console.error('Lead notification email failed:', emailResult.error);
    }

    return NextResponse.json({
      success: true,
      leadId: lead.id,
      emailSent: emailResult.sent,
      ...(emailResult.provider ? { emailProvider: emailResult.provider } : {}),
    });
  } catch (error: any) {
    console.error('Lead submit error:', error);
    return NextResponse.json({ error: 'Failed to submit' }, { status: 500 });
  }
}
