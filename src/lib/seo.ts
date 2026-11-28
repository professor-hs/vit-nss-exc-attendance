import { useEffect } from 'react';

export const SITE_ORIGIN = 'https://vit-nss-exc-attendance.netlify.app';
export const SITE_NAME = 'VIT NSS EXC Attendance Management System';
export const CONTACT_EMAIL = 'vitnss@vit.ac.in';
export const CONTACT_PHONE_DISPLAY = '+91 81228 82106';
export const CONTACT_PHONE_HREF = 'tel:+918122882106';
export const INSTAGRAM_HANDLE = '@nssvit_';
export const INSTAGRAM_URL = 'https://www.instagram.com/nssvit_/';

export interface PageSeoOptions {
  title: string;
  description: string;
  canonicalPath: string;
  noIndex?: boolean;
  ogType?: 'website' | 'article';
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function usePageSeo({
  title,
  description,
  canonicalPath,
  noIndex = false,
  ogType = 'website',
}: PageSeoOptions): void {
  useEffect(() => {
    const cleanPath = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`;
    const canonicalUrl = `${SITE_ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`;

    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', noIndex ? 'noindex, nofollow' : 'index, follow');
    upsertCanonical(canonicalUrl);

    upsertMeta('property', 'og:site_name', SITE_NAME);
    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonicalUrl);

    upsertMeta('name', 'twitter:card', 'summary');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
  }, [title, description, canonicalPath, noIndex, ogType]);
}
