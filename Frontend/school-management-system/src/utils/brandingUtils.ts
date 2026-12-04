import { resolveMediaUrl } from './mediaUtils';

const updateDocumentBranding = (name?: string, logoUrl?: string) => {
  if (typeof document === 'undefined') return;

  const effectiveName = (name || '').trim();
  if (effectiveName) {
    document.title = `${effectiveName}`;
  }

  if (logoUrl !== undefined) {
    try {
      const cleanLogo = (logoUrl || '').trim();
      let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.getElementsByTagName('head')[0]?.appendChild(link);
      }
      link.href = cleanLogo ? resolveMediaUrl(cleanLogo) : 'data:,';
    } catch {}
  }
};

/**
 * Dynamically applies SuperAdmin platform/company branding to the browser tab
 * directly from database-backed profile values.
 */
export const applyPlatformBranding = (companyName?: string, logoUrl?: string) => {
  updateDocumentBranding(companyName, logoUrl);
};

/**
 * Dynamically applies school branding across the browser tab title and favicon
 * directly from database-backed school settings.
 */
export const applySchoolBranding = (schoolName?: string, logoUrl?: string) => {
  updateDocumentBranding(schoolName, logoUrl);
};
