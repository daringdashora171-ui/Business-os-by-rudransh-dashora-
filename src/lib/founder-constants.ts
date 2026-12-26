export const FOUNDER_INQUIRY_TYPES = [
  { value: 'general', label: 'General Inquiry' },
  { value: 'partnership', label: 'Business Partnership' },
  { value: 'enterprise', label: 'Enterprise Solutions' },
  { value: 'feedback', label: 'Product Feedback' },
  { value: 'technical', label: 'Technical Issue' },
  { value: 'investment', label: 'Investment Inquiry' },
  { value: 'media', label: 'Media & Press' },
  { value: 'other', label: 'Other' },
] as const;

export type FounderInquiryTypeValue = (typeof FOUNDER_INQUIRY_TYPES)[number]['value'];

export const FOUNDER_INQUIRY_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'replied', label: 'Replied' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'archived', label: 'Archived' },
] as const;

export type FounderInquiryStatusValue = (typeof FOUNDER_INQUIRY_STATUSES)[number]['value'];

export function getInquiryTypeLabel(value: string): string {
  return FOUNDER_INQUIRY_TYPES.find((t) => t.value === value)?.label ?? value;
}

export function getInquiryStatusLabel(value: string): string {
  return FOUNDER_INQUIRY_STATUSES.find((s) => s.value === value)?.label ?? value;
}

export const INTERNATIONAL_COUNTRIES = [
  'India',
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Singapore',
  'United Arab Emirates',
  'Germany',
  'France',
  'Netherlands',
  'Switzerland',
  'Sweden',
  'Norway',
  'Denmark',
  'Ireland',
  'Spain',
  'Italy',
  'Poland',
  'Japan',
  'South Korea',
  'New Zealand',
  'Brazil',
  'Mexico',
  'South Africa',
  'Nigeria',
  'Kenya',
  'Indonesia',
  'Malaysia',
  'Philippines',
  'Thailand',
  'Vietnam',
  'Saudi Arabia',
  'Qatar',
  'Israel',
  'Turkey',
  'Portugal',
  'Belgium',
  'Austria',
  'Finland',
  'Other',
] as const;
