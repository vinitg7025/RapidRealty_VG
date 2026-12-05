export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { sendLeadNotificationEmail } from '@/lib/email';

const ALLOWED_ORIGINS = new Set([
  'https://www.11estates.com',
  'https://11estates.com',
  'https://app.11estates.com',
]);

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://www.11estates.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

// Public route - no auth needed for lead submission
export async function POST(request: Request) {
  const corsHeaders = getCorsHeaders(request);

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
      return NextResponse.json({ error: 'Name and phone are required' }, { status: 400, headers: corsHeaders });
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400, headers: corsHeaders });
    }

    const microsite = micrositeId
      ? await prisma.microsite.findUnique({ where: { id: micrositeId } })
      : await prisma.microsite.findUnique({ where: { slug: micrositeSlug } });

    if (!microsite || (microsite.status !== 'PUBLISHED' && !isPreview)) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404, headers: corsHeaders });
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

    return NextResponse.json(
      {
        success: true,
        leadId: lead.id,
        emailSent: emailResult.sent,
        ...(emailResult.provider ? { emailProvider: emailResult.provider } : {}),
      },
      { headers: corsHeaders }
    );
  } catch (error: any) {
    console.error('Lead submit error:', error);
    return NextResponse.json({ error: 'Failed to submit' }, { status: 500, headers: corsHeaders });
  }
}
