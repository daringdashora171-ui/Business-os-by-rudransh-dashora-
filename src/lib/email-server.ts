import nodemailer from 'nodemailer';
import { getInquiryTypeLabel } from './founder-constants.ts';

export type EmailDeliveryStatus = 'sent' | 'not_configured' | 'failed';

export interface EmailSendResult {
  status: EmailDeliveryStatus;
  provider: 'resend' | 'smtp' | 'none';
  detail: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderControls(raw: string): string {
  return raw.replace(/[\r\n\0]+/g, ' ').trim();
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim().length > 0);
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_HOST.trim().length > 0 &&
      process.env.SMTP_USER &&
      process.env.SMTP_USER.trim().length > 0 &&
      process.env.SMTP_PASS &&
      process.env.SMTP_PASS.trim().length > 0,
  );
}

export function isEmailConfigured(): boolean {
  return isResendConfigured() || isSmtpConfigured();
}

export function getEmailIntegrationInfo() {
  return {
    resendConfigured: isResendConfigured(),
    smtpConfigured: isSmtpConfigured(),
    founderEmailEnvConfigured: Boolean(process.env.FOUNDER_EMAIL && process.env.FOUNDER_EMAIL.trim().length > 0),
    emailFromConfigured: Boolean(
      (process.env.EMAIL_FROM && process.env.EMAIL_FROM.trim().length > 0) ||
        (process.env.SMTP_FROM && process.env.SMTP_FROM.trim().length > 0),
    ),
    activeProvider: isResendConfigured()
      ? ('resend' as const)
      : isSmtpConfigured()
        ? ('smtp' as const)
        : ('none' as const),
  };
}

function getFromAddress(fromName: string): string {
  const safeName = stripHeaderControls(fromName || 'BusinessOS').replace(/["<>]/g, '');
  const rawFrom = (process.env.EMAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || '').trim();
  if (!rawFrom) return `${safeName} <onboarding@resend.dev>`;
  if (rawFrom.includes('<') && rawFrom.includes('>')) return stripHeaderControls(rawFrom);
  return `${safeName} <${stripHeaderControls(rawFrom)}>`;
}

async function sendEmail(params: {
  to: string;
  replyTo?: string;
  fromName: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailSendResult> {
  const to = stripHeaderControls(params.to);
  const subject = stripHeaderControls(params.subject);
  const replyTo = params.replyTo ? stripHeaderControls(params.replyTo) : undefined;
  const from = getFromAddress(params.fromName);

  if (isResendConfigured()) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          ...(replyTo ? { reply_to: replyTo } : {}),
          subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        console.error('Resend email failed:', response.status, errBody.slice(0, 200));
        return {
          status: 'failed',
          provider: 'resend',
          detail: `Email provider returned status ${response.status}.`,
        };
      }
      return { status: 'sent', provider: 'resend', detail: 'Delivered via Resend.' };
    } catch (error) {
      console.error('Resend network error:', error);
      return { status: 'failed', provider: 'resend', detail: 'Could not reach email provider.' };
    }
  }

  if (isSmtpConfigured()) {
    try {
      const port = Number(process.env.SMTP_PORT || '587');
      const secure = process.env.SMTP_SECURE === 'true' || port === 465;
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST!.trim(),
        port: Number.isFinite(port) && port > 0 ? port : 587,
        secure,
        auth: {
          user: process.env.SMTP_USER!.trim(),
          pass: process.env.SMTP_PASS!.trim(),
        },
      });
      await transporter.sendMail({
        from,
        to,
        ...(replyTo ? { replyTo } : {}),
        subject,
        text: params.text,
        html: params.html,
      });
      return { status: 'sent', provider: 'smtp', detail: 'Delivered via SMTP.' };
    } catch (error) {
      console.error('SMTP email error:', error);
      return { status: 'failed', provider: 'smtp', detail: 'SMTP delivery failed.' };
    }
  }

  return {
    status: 'not_configured',
    provider: 'none',
    detail: 'No email provider configured (set RESEND_API_KEY or SMTP_* secrets).',
  };
}

function wrapEmailLayout(title: string, bodyHtml: string, footerText: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#F7F8FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0B0F19;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E6E9EF;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 28px;border-bottom:1px solid #ECEFF4;">
                <p style="margin:0;font-size:15px;font-weight:700;letter-spacing:-0.01em;color:#0B0F19;">BusinessOS</p>
                <h1 style="margin:8px 0 0;font-size:20px;font-weight:700;color:#0B0F19;line-height:1.3;">${escapeHtml(title)}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 28px;font-size:14px;line-height:1.65;color:#374151;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#FAFBFD;border-top:1px solid #ECEFF4;font-size:12px;color:#647082;line-height:1.5;">
                ${escapeHtml(footerText)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendFounderInquiryNotification(params: {
  founderEmail: string;
  referenceCode: string;
  fullName: string;
  senderEmail: string;
  companyName: string;
  country: string;
  inquiryType: string;
  subject: string;
  message: string;
  submittedAtIso: string;
}): Promise<EmailSendResult> {
  const typeLabel = getInquiryTypeLabel(params.inquiryType);
  const subject = `[Founder Inquiry · ${params.referenceCode}] ${typeLabel}: ${params.subject}`;
  const text = [
    `New direct inquiry for Rudransh Dashora (BusinessOS)`,
    `Reference: ${params.referenceCode}`,
    `Submitted: ${params.submittedAtIso}`,
    `From: ${params.fullName} <${params.senderEmail}>`,
    `Company: ${params.companyName || 'Not provided'}`,
    `Country: ${params.country}`,
    `Type: ${typeLabel}`,
    `Subject: ${params.subject}`,
    '',
    'Message:',
    params.message,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 16px;">A new inquiry was submitted through the BusinessOS Founder Contact form and saved to your Super Admin Founder Inbox.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 20px;font-size:13px;">
      <tr><td style="padding:7px 0;color:#647082;width:120px;border-bottom:1px solid #ECEFF4;">Reference</td><td style="padding:7px 0;color:#0B0F19;font-weight:600;border-bottom:1px solid #ECEFF4;">${escapeHtml(params.referenceCode)}</td></tr>
      <tr><td style="padding:7px 0;color:#647082;border-bottom:1px solid #ECEFF4;">Name</td><td style="padding:7px 0;color:#0B0F19;border-bottom:1px solid #ECEFF4;">${escapeHtml(params.fullName)}</td></tr>
      <tr><td style="padding:7px 0;color:#647082;border-bottom:1px solid #ECEFF4;">Email</td><td style="padding:7px 0;color:#0B0F19;border-bottom:1px solid #ECEFF4;">${escapeHtml(params.senderEmail)}</td></tr>
      <tr><td style="padding:7px 0;color:#647082;border-bottom:1px solid #ECEFF4;">Company</td><td style="padding:7px 0;color:#0B0F19;border-bottom:1px solid #ECEFF4;">${escapeHtml(params.companyName || 'Not provided')}</td></tr>
      <tr><td style="padding:7px 0;color:#647082;border-bottom:1px solid #ECEFF4;">Country</td><td style="padding:7px 0;color:#0B0F19;border-bottom:1px solid #ECEFF4;">${escapeHtml(params.country)}</td></tr>
      <tr><td style="padding:7px 0;color:#647082;border-bottom:1px solid #ECEFF4;">Inquiry Type</td><td style="padding:7px 0;color:#0B0F19;border-bottom:1px solid #ECEFF4;">${escapeHtml(typeLabel)}</td></tr>
      <tr><td style="padding:7px 0;color:#647082;border-bottom:1px solid #ECEFF4;">Subject</td><td style="padding:7px 0;color:#0B0F19;font-weight:600;border-bottom:1px solid #ECEFF4;">${escapeHtml(params.subject)}</td></tr>
    </table>
    <p style="margin:0 0 8px;font-size:12px;font-weight:600;color:#647082;">Message</p>
    <div style="background:#FAFBFD;border:1px solid #E6E9EF;border-radius:8px;padding:14px 16px;white-space:pre-wrap;color:#0B0F19;">${escapeHtml(params.message)}</div>
  `;

  return sendEmail({
    to: params.founderEmail,
    replyTo: params.senderEmail,
    fromName: 'BusinessOS Founder Inbox',
    subject,
    text,
    html: wrapEmailLayout(
      'New Direct Founder Inquiry',
      bodyHtml,
      'You received this notification because an inquiry was submitted via BusinessOS. Reply directly to respond or manage it inside Super Admin > Founder Inbox.',
    ),
  });
}

export async function sendSenderConfirmationEmail(params: {
  senderEmail: string;
  fullName: string;
  referenceCode: string;
  inquiryType: string;
  subject: string;
  replyToEmail?: string;
}): Promise<EmailSendResult> {
  const typeLabel = getInquiryTypeLabel(params.inquiryType);
  const subject = `We received your message — ${params.referenceCode} | BusinessOS`;
  const text = [
    `Hello ${params.fullName},`,
    '',
    `Thank you for reaching out directly to Rudransh Dashora, Founder & Creator of BusinessOS.`,
    `Your message has been logged securely under reference ${params.referenceCode}.`,
    '',
    `Inquiry Type: ${typeLabel}`,
    `Subject: ${params.subject}`,
    '',
    `Rudransh or the BusinessOS team will review your message and follow up as soon as possible.`,
    '',
    `Warm regards,`,
    `BusinessOS Team`,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello ${escapeHtml(params.fullName)},</p>
    <p style="margin:0 0 14px;">Thank you for reaching out directly to <strong>Rudransh Dashora</strong>, Founder &amp; Creator of BusinessOS. Your inquiry has been received and stored securely.</p>
    <div style="background:#FAFBFD;border:1px solid #E6E9EF;border-radius:8px;padding:14px 16px;margin:18px 0;font-size:13px;">
      <p style="margin:0 0 6px;"><span style="color:#647082;">Reference ID:</span> <strong style="color:#0B0F19;">${escapeHtml(params.referenceCode)}</strong></p>
      <p style="margin:0 0 6px;"><span style="color:#647082;">Inquiry Type:</span> <span style="color:#0B0F19;">${escapeHtml(typeLabel)}</span></p>
      <p style="margin:0;"><span style="color:#647082;">Subject:</span> <span style="color:#0B0F19;">${escapeHtml(params.subject)}</span></p>
    </div>
    <p style="margin:0;">We appreciate you taking the time to connect and will review your note carefully.</p>
    <p style="margin:18px 0 0;">Best regards,<br /><strong style="color:#0B0F19;">BusinessOS</strong></p>
  `;

  return sendEmail({
    to: params.senderEmail,
    ...(params.replyToEmail ? { replyTo: params.replyToEmail } : {}),
    fromName: 'Rudransh Dashora · BusinessOS',
    subject,
    text,
    html: wrapEmailLayout(
      'Your message has been received',
      bodyHtml,
      'This is an automated confirmation that your inquiry was submitted on the BusinessOS website. Please keep your reference ID for future correspondence.',
    ),
  });
}

export async function sendFounderReplyEmail(params: {
  recipientEmail: string;
  recipientName: string;
  referenceCode: string;
  subject: string;
  message: string;
  replyToEmail?: string;
}): Promise<EmailSendResult> {
  const emailSubject = `${stripHeaderControls(params.subject)} [${params.referenceCode}]`;
  const text = [
    `Hello ${params.recipientName},`,
    '',
    params.message,
    '',
    `— Rudransh Dashora`,
    `Founder & Creator, BusinessOS`,
    `Reference: ${params.referenceCode}`,
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 14px;">Hello ${escapeHtml(params.recipientName)},</p>
    <div style="white-space:pre-wrap;color:#0B0F19;margin:0 0 20px;">${escapeHtml(params.message)}</div>
    <p style="margin:0;color:#374151;">Best regards,<br /><strong style="color:#0B0F19;">Rudransh Dashora</strong><br /><span style="font-size:12px;color:#647082;">Founder &amp; Creator of BusinessOS</span></p>
  `;

  return sendEmail({
    to: params.recipientEmail,
    ...(params.replyToEmail ? { replyTo: params.replyToEmail } : {}),
    fromName: 'Rudransh Dashora · BusinessOS',
    subject: emailSubject,
    text,
    html: wrapEmailLayout(
      stripHeaderControls(params.subject),
      bodyHtml,
      `Reply regarding BusinessOS Founder Inquiry ${params.referenceCode}.`,
    ),
  });
}
