import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RequireAdmin, RequireVerifiedStudent } from '../src/components/layout/ProtectedRoute';
import { AuthProvider } from '../src/context/AuthContext';
import { AdminLoginPage } from '../src/pages/AdminLoginPage';
import { LandingPage } from '../src/pages/LandingPage';
import { PrivacyPolicyPage } from '../src/pages/PrivacyPolicyPage';
import { TermsOfServicePage } from '../src/pages/TermsOfServicePage';

describe('Public Pages & Route Protection UI', () => {
  it('renders Apple-inspired VIT NSS landing page hero, preview, and legal links', () => {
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
    expect(screen.getByText(/Illustrative interface preview/i)).toBeInTheDocument();
    expect(screen.queryByText(/VIT Vellore · Fall 2026–27/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Terms of Service/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Privacy Policy/i })).toBeInTheDocument();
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

  it('renders Terms of Service and Privacy Policy with institutional review markers', () => {
    const { unmount } = render(
      <MemoryRouter>
        <TermsOfServicePage />
      </MemoryRouter>
    );
    expect(screen.getAllByText(/DRAFT - REQUIRES INSTITUTIONAL REVIEW/i).length).toBeGreaterThan(0);
    unmount();

    render(
      <MemoryRouter>
        <PrivacyPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getAllByText(/DRAFT - REQUIRES INSTITUTIONAL REVIEW/i).length).toBeGreaterThan(0);
  });
});
