import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ConsentBanner } from '@/components/common/ConsentBanner';
import { IconClose, IconMenu } from '@/components/common/Icons';
import {
  CONTACT_EMAIL,
  CONTACT_PHONE_DISPLAY,
  CONTACT_PHONE_HREF,
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
} from '@/lib/seo';

interface PublicLayoutProps {
  children: React.ReactNode;
  subtitle?: string;
  headerAction?: React.ReactNode;
}

const PUBLIC_NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact Us' },
  { to: '/admin/login', label: 'Administrator Access' },
];

const FOOTER_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact Us' },
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms and Conditions' },
  { to: '/disclaimer', label: 'Disclaimer' },
];

export function PublicFooter() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          {/* Website Identity */}
          <div className="space-y-2 md:col-span-5">
            <p className="text-sm font-semibold text-ink">
              Service to the Society · NSS EXC Attendance
            </p>
            <p className="text-xs leading-relaxed text-muted">
              A student-focused National Service Scheme (NSS) EXC attendance and credit-hour
              tracking platform. &ldquo;Not Me, But You&rdquo;
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-xs text-muted">
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-medium text-forest transition-colors hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
              <span aria-hidden="true" className="text-line">
                ·
              </span>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-forest transition-colors hover:underline"
              >
                Instagram {INSTAGRAM_HANDLE}
              </a>
              <span aria-hidden="true" className="text-line">
                ·
              </span>
              <a
                href={CONTACT_PHONE_HREF}
                className="font-medium text-ink transition-colors hover:text-forest hover:underline"
              >
                {CONTACT_PHONE_DISPLAY}
              </a>
            </div>
          </div>

          {/* Site Navigation */}
          <div className="md:col-span-7 md:flex md:flex-col md:items-end md:justify-between">
            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted"
            >
              {FOOTER_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="transition-colors hover:text-ink"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                to="/admin/login"
                className="transition-colors hover:text-ink"
              >
                Administrator Access
              </Link>
            </nav>

            <p className="mt-6 text-xs text-subtle md:mt-4">
              &copy; {currentYear} Service to the Society – NSS EXC Attendance Management System.
              All rights reserved.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout({
  children,
  subtitle = 'National Service Scheme',
  headerAction,
}: PublicLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-forest focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="min-w-0 focus-visible:outline-none">
            <BrandLogo size="sm" subtitle={subtitle} />
          </Link>

          <nav
            className="hidden items-center gap-6 text-sm text-muted md:flex"
            aria-label="Primary navigation"
          >
            {PUBLIC_NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `transition-colors ${
                    isActive ? 'font-medium text-forest-dark' : 'hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {headerAction ?? (
              <Link to="/" className="btn-primary px-4 py-2 text-xs">
                Student Sign In
              </Link>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg border border-line p-2 text-ink md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <IconClose className="h-4 w-4" /> : <IconMenu className="h-4 w-4" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-4 py-4 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col space-y-2.5 text-sm text-muted">
              {FOOTER_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-2 py-1.5 transition-colors ${
                      isActive ? 'bg-sage font-medium text-forest-dark' : 'hover:text-ink'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <Link
                to="/admin/login"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg px-2 py-1.5 hover:text-ink"
              >
                Administrator Access
              </Link>
              {headerAction && <div className="pt-2">{headerAction}</div>}
            </nav>
          </div>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <PublicFooter />
      <ConsentBanner />
    </div>
  );
}
