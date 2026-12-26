import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Globe2,
  Lock,
  MailCheck,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Button, Input, Label, Select, Textarea } from '../ui/primitives';
import {
  FOUNDER_INQUIRY_TYPES,
  INTERNATIONAL_COUNTRIES,
  getInquiryTypeLabel,
  type FounderInquiryTypeValue,
} from '../../lib/founder-constants';
import type { FounderProfileCms } from '../../types';

function sanitizeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface FieldErrors {
  fullName?: string;
  email?: string;
  country?: string;
  inquiryType?: string;
  subject?: string;
  message?: string;
}

interface SubmissionReceipt {
  referenceCode: string;
  fullName: string;
  inquiryType: FounderInquiryTypeValue;
  subject: string;
  confirmationEmailStatus: 'sent' | 'not_configured' | 'failed';
}

export function FounderContactSection({
  founderCms,
}: {
  founderCms?: FounderProfileCms;
}) {
  const formStartedAtRef = useRef<number>(Date.now());

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [country, setCountry] = useState('');
  const [inquiryType, setInquiryType] = useState<FounderInquiryTypeValue>('general');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot field

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);

  const heading = founderCms?.heading?.trim() || 'Connect Directly with the Founder';
  const description =
    founderCms?.description?.trim() ||
    'Have a question, business proposal, partnership opportunity, or feedback about BusinessOS? Connect directly with Rudransh Dashora. Your ideas, suggestions, and business inquiries are always welcome.';
  const founderName = founderCms?.founderName?.trim() || 'Rudransh Dashora';
  const founderRole = founderCms?.founderRole?.trim() || 'Founder & Creator of BusinessOS';
  const intro =
    founderCms?.intro?.trim() ||
    'BusinessOS is designed and built with a straightforward conviction: modern businesses deserve one calm, unified workspace instead of juggling disconnected tools every day.';
  const vision =
    founderCms?.vision?.trim() ||
    'To give startups, small businesses, service teams, and growing companies around the world practical operational clarity—combining customer management, financial visibility, execution workflows, and intelligent assistance in a single reliable platform.';
  const responseNote =
    founderCms?.responseNote?.trim() ||
    'Every message submitted here goes directly to the private founder inbox.';

  const verifiedSocialLinks = useMemo(() => {
    const raw = founderCms?.socialLinks;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => {
        const href = sanitizeExternalUrl(item?.url);
        if (!href) return null;
        const label =
          (typeof item?.label === 'string' && item.label.trim()) ||
          (typeof item?.platform === 'string' && item.platform.trim()) ||
          'Official Profile';
        return { label, href };
      })
      .filter((x): x is { label: string; href: string } => x !== null);
  }, [founderCms?.socialLinks]);

  function validateClient(): FieldErrors {
    const errors: FieldErrors = {};
    if (fullName.trim().length < 2) {
      errors.fullName = 'Please enter your full name.';
    }
    const emailTrim = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!country.trim()) {
      errors.country = 'Please select your country.';
    }
    if (!inquiryType) {
      errors.inquiryType = 'Please choose an inquiry type.';
    }
    if (subject.trim().length < 3) {
      errors.subject = 'Please add a short subject (at least 3 characters).';
    }
    if (message.trim().length < 15) {
      errors.message = 'Please write at least 15 characters so we have helpful context.';
    }
    return errors;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    const errors = validateClient();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const res = await fetch('/api/founder-contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          companyName: companyName.trim(),
          country: country.trim(),
          inquiryType,
          subject: subject.trim(),
          message: message.trim(),
          website,
          formStartedAt: formStartedAtRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit your inquiry right now. Please try again.');
      }

      setReceipt({
        referenceCode: String(data.referenceCode || 'RECEIVED'),
        fullName: fullName.trim(),
        inquiryType,
        subject: subject.trim(),
        confirmationEmailStatus:
          data.confirmationEmailStatus === 'sent'
            ? 'sent'
            : data.confirmationEmailStatus === 'failed'
              ? 'failed'
              : 'not_configured',
      });

      setFullName('');
      setEmail('');
      setCompanyName('');
      setCountry('');
      setInquiryType('general');
      setSubject('');
      setMessage('');
      setWebsite('');
      setFieldErrors({});
      formStartedAtRef.current = Date.now();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to send your message. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleSendAnother() {
    setReceipt(null);
    setSubmitError(null);
    formStartedAtRef.current = Date.now();
  }

  const initials = founderName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <section
      id="founder"
      className="py-24 md:py-28 border-t border-[#ECEFF4] bg-[#FAFBFD]"
    >
      <div className="max-w-6xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-80px' }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-2xl mb-14"
        >
          <p className="text-xs font-medium text-[#2563EB] mb-3">Founder Desk</p>
          <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-[#0B0F19] leading-[1.15]">
            {heading}
          </h2>
          <p className="mt-4 text-base text-[#525D6D] leading-relaxed">
            {description}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Founder Profile Column */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.45, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5 rounded-2xl border border-[#E6E9EF] bg-white p-7 md:p-8 elevation-card space-y-7"
          >
            {/* Editorial Monogram Header */}
            <div className="flex items-center gap-4">
              <div
                aria-hidden="true"
                className="w-16 h-16 rounded-2xl bg-[#0B0F19] text-white flex items-center justify-center shrink-0 border border-[#1E2536]"
              >
                <span className="font-display text-xl font-semibold tracking-tight">
                  {initials || 'RD'}
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-xl font-bold tracking-tight text-[#0B0F19]">
                  {founderName}
                </h3>
                <p className="text-sm text-[#525D6D] mt-0.5">{founderRole}</p>
              </div>
            </div>

            {/* Founder Introduction */}
            <div className="space-y-2.5 pt-6 border-t border-[#ECEFF4]">
              <p className="text-xs font-medium text-[#647082]">About the Founder</p>
              <p className="text-sm text-[#374151] leading-relaxed">{intro}</p>
            </div>

            {/* Business Vision */}
            <div className="space-y-2.5 pt-6 border-t border-[#ECEFF4]">
              <p className="text-xs font-medium text-[#647082]">Business Vision</p>
              <p className="text-sm text-[#374151] leading-relaxed">{vision}</p>
            </div>

            {/* Official Profiles (only rendered when configured by admin) */}
            {verifiedSocialLinks.length > 0 ? (
              <div className="space-y-3 pt-6 border-t border-[#ECEFF4]">
                <p className="text-xs font-medium text-[#647082]">Official Profiles</p>
                <div className="flex flex-wrap gap-2.5">
                  {verifiedSocialLinks.map((link) => (
                    <a
                      key={`${link.label}-${link.href}`}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#DCE1EA] bg-white text-xs font-medium text-[#0B0F19] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors whitespace-nowrap shrink-0"
                    >
                      <span>{link.label}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Direct Channel Highlights */}
            <div className="pt-6 border-t border-[#ECEFF4] space-y-3.5">
              <div className="flex items-start gap-3 text-xs text-[#525D6D]">
                <Globe2 className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Open to customers, partners, enterprises, investors, and international teams worldwide.
                </p>
              </div>
              <div className="flex items-start gap-3 text-xs text-[#525D6D]">
                <Lock className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {responseNote} Private contact addresses are never published publicly.
                </p>
              </div>
              <div className="flex items-start gap-3 text-xs text-[#525D6D]">
                <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Protected with server-side validation, rate limiting, and encrypted database storage.
                </p>
              </div>
            </div>
          </motion.div>

          {/* Direct Inquiry Form Column */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.45, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7 rounded-2xl border border-[#E6E9EF] bg-white p-7 md:p-8 elevation-soft"
          >
            {receipt ? (
              <div className="py-6 space-y-6">
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-xl font-bold text-[#0B0F19]">
                      Your message has been delivered to the founder inbox
                    </h3>
                    <p className="text-sm text-[#525D6D] leading-relaxed">
                      Thank you, {receipt.fullName}. Your inquiry has been saved securely for {founderName} to review.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#ECEFF4] bg-[#FAFBFD] p-5 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-4 border-b border-[#ECEFF4] pb-2.5">
                    <span className="text-xs text-[#647082]">Reference ID</span>
                    <span className="font-mono text-xs font-semibold text-[#0B0F19] tabular-nums">
                      {receipt.referenceCode}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-b border-[#ECEFF4] pb-2.5">
                    <span className="text-xs text-[#647082]">Inquiry Type</span>
                    <span className="text-xs font-medium text-[#0B0F19]">
                      {getInquiryTypeLabel(receipt.inquiryType)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-[#647082]">Subject</span>
                    <span className="text-xs font-medium text-[#0B0F19] text-right truncate max-w-[260px]">
                      {receipt.subject}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 text-xs text-[#525D6D]">
                  <MailCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {receipt.confirmationEmailStatus === 'sent'
                      ? 'A confirmation email with your reference ID has been sent to your email address.'
                      : 'Please save your reference ID above for your records. Your inquiry is already safely logged in the private founder inbox.'}
                  </p>
                </div>

                <div className="pt-2">
                  <Button variant="secondary" onClick={handleSendAnother}>
                    Send another message
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#ECEFF4]">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#0B0F19]">
                      Send a Direct Message
                    </h3>
                    <p className="text-xs text-[#647082] mt-0.5">
                      Fields marked with * are required.
                    </p>
                  </div>
                </div>

                {/* Invisible honeypot field for bot filtering */}
                <div
                  aria-hidden="true"
                  className="absolute left-[-9999px] top-auto w-px h-px overflow-hidden opacity-0 pointer-events-none"
                >
                  <label htmlFor="founder-website-field">Website</label>
                  <input
                    id="founder-website-field"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 leading-relaxed"
                  >
                    {submitError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="founder-full-name">Full Name *</Label>
                    <Input
                      id="founder-full-name"
                      type="text"
                      autoComplete="name"
                      placeholder="Your full name"
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      className={fieldErrors.fullName ? 'border-red-400 focus-visible:border-red-500' : ''}
                    />
                    {fieldErrors.fullName && (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="founder-email">Email Address *</Label>
                    <Input
                      id="founder-email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@company.com"
                      maxLength={160}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                      className={fieldErrors.email ? 'border-red-400 focus-visible:border-red-500' : ''}
                    />
                    {fieldErrors.email && (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.email}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="founder-company">Company Name</Label>
                    <Input
                      id="founder-company"
                      type="text"
                      autoComplete="organization"
                      placeholder="Company or organization (optional)"
                      maxLength={120}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label htmlFor="founder-country">Country *</Label>
                    <Select
                      id="founder-country"
                      value={country}
                      onChange={(e) => {
                        setCountry(e.target.value);
                        if (fieldErrors.country) setFieldErrors((p) => ({ ...p, country: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.country)}
                      className={fieldErrors.country ? 'border-red-400 focus-visible:border-red-500' : ''}
                    >
                      <option value="">Select country</option>
                      {INTERNATIONAL_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                    {fieldErrors.country && (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.country}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="founder-inquiry-type">Inquiry Type *</Label>
                    <Select
                      id="founder-inquiry-type"
                      value={inquiryType}
                      onChange={(e) => setInquiryType(e.target.value as FounderInquiryTypeValue)}
                    >
                      {FOUNDER_INQUIRY_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <Label htmlFor="founder-subject">Subject *</Label>
                    <Input
                      id="founder-subject"
                      type="text"
                      placeholder="Brief summary of your inquiry"
                      maxLength={160}
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        if (fieldErrors.subject) setFieldErrors((p) => ({ ...p, subject: undefined }));
                      }}
                      aria-invalid={Boolean(fieldErrors.subject)}
                      className={fieldErrors.subject ? 'border-red-400 focus-visible:border-red-500' : ''}
                    />
                    {fieldErrors.subject && (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.subject}</p>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <Label htmlFor="founder-message" className="mb-0">
                      Message *
                    </Label>
                    <span className="font-mono text-[11px] text-[#8A94A3] tabular-nums">
                      {message.length}/4000
                    </span>
                  </div>
                  <Textarea
                    id="founder-message"
                    rows={5}
                    maxLength={4000}
                    placeholder="Share details about your question, proposal, partnership idea, or feedback…"
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      if (fieldErrors.message) setFieldErrors((p) => ({ ...p, message: undefined }));
                    }}
                    aria-invalid={Boolean(fieldErrors.message)}
                    className={fieldErrors.message ? 'border-red-400 focus-visible:border-red-500' : ''}
                  />
                  {fieldErrors.message && (
                    <p className="mt-1 text-[11px] text-red-600">{fieldErrors.message}</p>
                  )}
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-[11px] text-[#647082] leading-relaxed">
                    Your details are used solely to review and respond to this inquiry.
                  </p>
                  <Button
                    type="submit"
                    variant="accent"
                    size="lg"
                    disabled={submitting}
                    className="sm:w-auto w-full"
                  >
                    <Send className="w-4 h-4" />
                    {submitting ? 'Sending…' : 'Send to Founder'}
                  </Button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
