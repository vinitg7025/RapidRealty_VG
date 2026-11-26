import nodemailer from 'nodemailer';

export interface LeadNotificationPayload {
  leadId: string;
  name: string;
  phone: string;
  email: string;
  message?: string;
  projectName: string;
  builderName: string;
  location?: string;
  city?: string;
  micrositeSlug: string;
  micrositeUrl: string;
  submittedAt: Date;
}

export interface EmailDeliveryResult {
  sent: boolean;
  provider?: 'resend' | 'smtp';
  error?: string;
}

const DEFAULT_RECIPIENT = 'priyanka@11estates.com';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function buildLeadEmailContent(payload: LeadNotificationPayload) {
  const formattedTime = payload.submittedAt.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const locationDisplay = [payload.location, payload.city].filter(Boolean).join(', ');
  const subjectParts = [payload.projectName, payload.builderName ? `by ${payload.builderName}` : ''].filter(Boolean);
  const subject = `New Microsite Enquiry: ${subjectParts.join(' ')} — ${payload.name}`;

  const safeName = escapeHtml(payload.name);
  const safePhone = escapeHtml(payload.phone);
  const safePhoneHref = escapeHtml(payload.phone.replace(/[^+\d]/g, ''));
  const safeEmail = payload.email ? escapeHtml(payload.email) : '';
  const safeProject = escapeHtml(payload.projectName || 'N/A');
  const safeBuilder = escapeHtml(payload.builderName || 'N/A');
  const safeLocation = escapeHtml(locationDisplay || 'N/A');
  const safeSlug = escapeHtml(payload.micrositeSlug || 'N/A');
  const safeUrl = escapeHtml(payload.micrositeUrl || '');
  const safeMessage = payload.message ? escapeHtml(payload.message) : '';
  const safeLeadId = escapeHtml(payload.leadId);
  const safeTime = escapeHtml(formattedTime);

  const text = [
    'New Lead Enquiry — 11 Estates Microsite',
    '========================================',
    `Project Name: ${payload.projectName || 'N/A'}`,
    `Builder Name: ${payload.builderName || 'N/A'}`,
    ...(locationDisplay ? [`Location: ${locationDisplay}`] : []),
    `Microsite: ${payload.micrositeUrl || payload.micrositeSlug}`,
    '',
    'Contact Details',
    '---------------',
    `Name: ${payload.name}`,
    `Phone: ${payload.phone}`,
    `Email: ${payload.email || 'Not provided'}`,
    ...(payload.message ? [`Message: ${payload.message}`] : []),
    '',
    `Submitted At (IST): ${formattedTime}`,
    `Lead ID: ${payload.leadId}`,
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #121212; color: #f5f5f5; padding: 32px 20px;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #1a1a1a; border: 1px solid #333333; border-radius: 12px; overflow: hidden;">
        <div style="background-color: #000000; padding: 24px 28px; border-bottom: 1px solid #2b2b2b;">
          <p style="margin: 0 0 6px; font-size: 11px; letter-spacing: 0.2em; text-transform: uppercase; color: #f59e0b; font-weight: 600;">
            11 Estates · New Microsite Enquiry
          </p>
          <h1 style="margin: 0; font-size: 22px; font-weight: 600; color: #ffffff;">
            ${safeProject}
          </h1>
          <p style="margin: 6px 0 0; font-size: 13px; color: #a3a3a3;">
            Builder: <strong style="color: #ffffff;">${safeBuilder}</strong>${locationDisplay ? ` &nbsp;·&nbsp; ${safeLocation}` : ''}
          </p>
        </div>

        <div style="padding: 24px 28px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; width: 140px; border-bottom: 1px solid #2a2a2a;">Full Name</td>
              <td style="padding: 10px 0; color: #ffffff; font-weight: 600; border-bottom: 1px solid #2a2a2a;">${safeName}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; border-bottom: 1px solid #2a2a2a;">Phone / Mobile</td>
              <td style="padding: 10px 0; border-bottom: 1px solid #2a2a2a;">
                <a href="tel:${safePhoneHref}" style="color: #f59e0b; text-decoration: none; font-weight: 600;">${safePhone}</a>
              </td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; border-bottom: 1px solid #2a2a2a;">Email Address</td>
              <td style="padding: 10px 0; color: #ffffff; border-bottom: 1px solid #2a2a2a;">
                ${safeEmail ? `<a href="mailto:${safeEmail}" style="color: #ffffff; text-decoration: underline;">${safeEmail}</a>` : '<span style="color: #737373;">Not provided</span>'}
              </td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; border-bottom: 1px solid #2a2a2a;">Project Name</td>
              <td style="padding: 10px 0; color: #ffffff; border-bottom: 1px solid #2a2a2a;">${safeProject}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; border-bottom: 1px solid #2a2a2a;">Builder Name</td>
              <td style="padding: 10px 0; color: #ffffff; border-bottom: 1px solid #2a2a2a;">${safeBuilder}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; border-bottom: 1px solid #2a2a2a;">Microsite</td>
              <td style="padding: 10px 0; border-bottom: 1px solid #2a2a2a;">
                ${safeUrl ? `<a href="${safeUrl}" style="color: #f59e0b; text-decoration: underline;">${safeUrl}</a>` : `<span style="color: #ffffff;">/${safeSlug}</span>`}
              </td>
            </tr>
            ${safeMessage ? `
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3; border-bottom: 1px solid #2a2a2a;">Message</td>
              <td style="padding: 10px 0; color: #ffffff; border-bottom: 1px solid #2a2a2a;">${safeMessage}</td>
            </tr>` : ''}
            <tr>
              <td style="padding: 10px 0; color: #a3a3a3;">Submitted (IST)</td>
              <td style="padding: 10px 0; color: #a3a3a3;">${safeTime} &nbsp;·&nbsp; ID: ${safeLeadId}</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `;

  return { subject, text, html };
}

async function sendViaResend(
  toEmail: string,
  replyTo: string | undefined,
  subject: string,
  html: string,
  text: string
): Promise<EmailDeliveryResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, error: 'RESEND_API_KEY not configured' };
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || '11 Estates <onboarding@resend.dev>';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [toEmail],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => `HTTP ${response.status}`);
    return { sent: false, error: `Resend error (${response.status}): ${errText}` };
  }

  return { sent: true, provider: 'resend' };
}

async function sendViaSmtp(
  toEmail: string,
  replyTo: string | undefined,
  subject: string,
  html: string,
  text: string
): Promise<EmailDeliveryResult> {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const host = process.env.SMTP_HOST?.trim() || (user ? 'smtp.gmail.com' : '');

  if (!host || !user || !pass) {
    return { sent: false, error: 'SMTP credentials not configured' };
  }

  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  const from = process.env.SMTP_FROM?.trim() || `11 Estates <${user}>`;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: toEmail,
    ...(replyTo ? { replyTo } : {}),
    subject,
    html,
    text,
  });

  return { sent: true, provider: 'smtp' };
}

/**
 * Sends a microsite lead notification email to the configured 11 Estates recipient,
 * attempting Resend first when configured and falling back to SMTP (Nodemailer).
 */
export async function sendLeadNotificationEmail(
  payload: LeadNotificationPayload
): Promise<EmailDeliveryResult> {
  const toEmail = process.env.LEAD_NOTIFICATION_EMAIL?.trim() || DEFAULT_RECIPIENT;
  const replyTo = payload.email && isValidEmail(payload.email) ? payload.email : undefined;
  const { subject, html, text } = buildLeadEmailContent(payload);

  const errors: string[] = [];

  if (process.env.RESEND_API_KEY?.trim()) {
    try {
      const resendResult = await sendViaResend(toEmail, replyTo, subject, html, text);
      if (resendResult.sent) return resendResult;
      if (resendResult.error) errors.push(resendResult.error);
    } catch (err: any) {
      errors.push(`Resend exception: ${err?.message ?? String(err)}`);
    }
  }

  if (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    try {
      const smtpResult = await sendViaSmtp(toEmail, replyTo, subject, html, text);
      if (smtpResult.sent) return smtpResult;
      if (smtpResult.error) errors.push(smtpResult.error);
    } catch (err: any) {
      errors.push(`SMTP exception: ${err?.message ?? String(err)}`);
    }
  }

  if (errors.length === 0) {
    return {
      sent: false,
      error: 'No email transport configured (set RESEND_API_KEY or SMTP_USER and SMTP_PASS)',
    };
  }

  return { sent: false, error: errors.join(' | ') };
}

