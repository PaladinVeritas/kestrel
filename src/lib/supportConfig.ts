import { sanitizeExternalUrl } from '@/lib/security';

export interface SponsorConfig {
  name: string;
  tagline: string;
  url: string;
  badge?: string;
}

export interface ReferralUrls {
  nanogpt?: string;
  openrouter?: string;
  tavily?: string;
  serper?: string;
  brave?: string;
}

export interface PublicSupportConfig {
  supportUrl: string;
  supportLabel: string;
  sponsor: SponsorConfig | null;
  referrals: ReferralUrls;
}

export function getPublicSupportConfig(): PublicSupportConfig {
  const supportUrl = sanitizeExternalUrl(
    process.env.SUPPORT_URL?.trim() || 'https://ko-fi.com/artemisunchained',
  );
  const supportLabel =
    process.env.SUPPORT_LABEL?.trim() || 'Support on Ko-fi';

  const sponsorName = process.env.SPONSOR_NAME?.trim() || '';
  const sponsorTagline = process.env.SPONSOR_TAGLINE?.trim() || '';
  const sponsorUrl = sanitizeExternalUrl(process.env.SPONSOR_URL?.trim() || '');
  const sponsorBadge = process.env.SPONSOR_BADGE?.trim() || 'Partner';

  const sponsor: SponsorConfig | null =
    sponsorName && sponsorUrl
      ? {
          name: sponsorName,
          tagline: sponsorTagline || 'Privacy-first research infrastructure',
          url: sponsorUrl,
          badge: sponsorBadge,
        }
      : null;

  const referrals: ReferralUrls = {
    ...(sanitizeExternalUrl(process.env.REFERRAL_NANOGPT_URL)
      ? { nanogpt: sanitizeExternalUrl(process.env.REFERRAL_NANOGPT_URL) }
      : {}),
    ...(sanitizeExternalUrl(process.env.REFERRAL_OPENROUTER_URL)
      ? { openrouter: sanitizeExternalUrl(process.env.REFERRAL_OPENROUTER_URL) }
      : {}),
    ...(sanitizeExternalUrl(process.env.REFERRAL_TAVILY_URL)
      ? { tavily: sanitizeExternalUrl(process.env.REFERRAL_TAVILY_URL) }
      : {}),
    ...(sanitizeExternalUrl(process.env.REFERRAL_SERPER_URL)
      ? { serper: sanitizeExternalUrl(process.env.REFERRAL_SERPER_URL) }
      : {}),
    ...(sanitizeExternalUrl(process.env.REFERRAL_BRAVE_URL)
      ? { brave: sanitizeExternalUrl(process.env.REFERRAL_BRAVE_URL) }
      : {}),
  };

  return {
    supportUrl,
    supportLabel,
    sponsor,
    referrals,
  };
}
