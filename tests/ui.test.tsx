import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RequireAdmin, RequireVerifiedStudent } from '../src/components/layout/ProtectedRoute';
import { AuthProvider } from '../src/context/AuthContext';
import { AboutUsPage } from '../src/pages/AboutUsPage';
import { AdminLoginPage } from '../src/pages/AdminLoginPage';
import { ContactUsPage } from '../src/pages/ContactUsPage';
import { DisclaimerPage } from '../src/pages/DisclaimerPage';
import { LandingPage } from '../src/pages/LandingPage';
import { PrivacyPolicyPage } from '../src/pages/PrivacyPolicyPage';
import { TermsOfServicePage } from '../src/pages/TermsOfServicePage';

describe('Public Pages & Route Protection UI', () => {
  it('renders Apple-inspired VIT NSS landing page hero, preview, and complete footer links', () => {
    render(
      <AuthProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </AuthProvider>
    );

    expect(screen.getByRole('heading', { name: /Your NSS journey\./i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Student Sign In/i })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Administrator Access/i }).length).toBeGreaterThan(
      0
    );
    expect(screen.queryByText(/Illustrative interface preview/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Frequently asked questions/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fall Semester 2026–27/i)).not.toBeInTheDocument();

    // Required footer pages verified specifically inside <footer>
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: /^Home$/i })).toHaveAttribute('href', '/');
    expect(within(footer).getByRole('link', { name: /^About Us$/i })).toHaveAttribute(
      'href',
      '/about'
    );
    expect(within(footer).getByRole('link', { name: /^Contact Us$/i })).toHaveAttribute(
      'href',
      '/contact'
    );
    expect(within(footer).getByRole('link', { name: /^Privacy Policy$/i })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(within(footer).getByRole('link', { name: /^Terms and Conditions$/i })).toHaveAttribute(
      'href',
      '/terms'
    );
    expect(within(footer).getByRole('link', { name: /^Disclaimer$/i })).toHaveAttribute(
      'href',
      '/disclaimer'
    );

    // Footer contact links & copyright year
    const emailLink = within(footer).getByRole('link', { name: /vitnss@vit\.ac\.in/i });
    expect(emailLink).toHaveAttribute('href', 'mailto:vitnss@vit.ac.in');
    const igLink = within(footer).getByRole('link', { name: /@nssvit_/i });
    expect(igLink).toHaveAttribute('href', 'https://www.instagram.com/nssvit_/');
    expect(within(footer).getByText(new RegExp(`${new Date().getFullYear()}`))).toBeInTheDocument();

    // Cookie consent banner appears on public pages and dismisses cleanly
    const essentialBtn = screen.getByRole('button', { name: /Essential Only/i });
    expect(essentialBtn).toBeInTheDocument();
    fireEvent.click(essentialBtn);
    expect(screen.queryByRole('button', { name: /Essential Only/i })).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users away from /admin to /admin/login', () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/admin']}>
          <Routes>
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <div>Secret Admin Area</div>
                </RequireAdmin>
              }
            />
            <Route
              path="/dashboard"
              element={
                <RequireVerifiedStudent>
                  <div>Student Dashboard</div>
                </RequireVerifiedStudent>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    expect(screen.queryByText('Secret Admin Area')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Administrator Sign In/i })).toBeInTheDocument();
  });

  it('renders About Us, Contact Us (exact email, Instagram, phone), and Disclaimer pages', () => {
    const aboutRender = render(
      <MemoryRouter>
        <AboutUsPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /About Us/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText(/EXC credit-hour/i)).toBeInTheDocument();
    aboutRender.unmount();

    const contactRender = render(
      <MemoryRouter>
        <ContactUsPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Contact Us/i, level: 1 })).toBeInTheDocument();
    const mailLinks = screen.getAllByRole('link', { name: /vitnss@vit\.ac\.in/i });
    expect(mailLinks.some((a) => a.getAttribute('href') === 'mailto:vitnss@vit.ac.in')).toBe(true);
    const instaLinks = screen.getAllByRole('link', { name: /@nssvit_/i });
    expect(
      instaLinks.some((a) => a.getAttribute('href') === 'https://www.instagram.com/nssvit_/')
    ).toBe(true);
    const phoneLinks = screen.getAllByRole('link', { name: /\+91 81228 82106/i });
    expect(phoneLinks.some((a) => a.getAttribute('href') === 'tel:+918122882106')).toBe(true);
    contactRender.unmount();

    render(
      <MemoryRouter>
        <DisclaimerPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Disclaimer/i, level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/DRAFT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/REQUIRES INSTITUTIONAL REVIEW/i)).not.toBeInTheDocument();
  });

  it('renders Terms and Conditions and Privacy Policy cleanly without draft markers', () => {
    const { unmount } = render(
      <MemoryRouter>
        <TermsOfServicePage />
      </MemoryRouter>
    );
    expect(
      screen.getByRole('heading', { name: /Terms and Conditions/i, level: 1 })
    ).toBeInTheDocument();
    expect(screen.queryByText(/DRAFT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/REQUIRES INSTITUTIONAL REVIEW/i)).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: /Privacy Policy/i, level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/DRAFT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/REQUIRES INSTITUTIONAL REVIEW/i)).not.toBeInTheDocument();
  });
});
