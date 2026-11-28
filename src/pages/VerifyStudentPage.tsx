import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  isValidVitRegistrationNumber,
  normalizeRegistrationNumber,
} from '@shared/validation';
import { AlertBanner } from '@/components/common/AlertBanner';
import { BrandLogo } from '@/components/common/BrandLogo';
import { IconArrowRight, IconLogout, IconSpinner } from '@/components/common/Icons';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { usePageSeo } from '@/lib/seo';

export function VerifyStudentPage() {
  usePageSeo({
    title: 'Student Verification | VIT NSS EXC Attendance',
    description: 'Verify your VIT registration number to access NSS EXC attendance records.',
    canonicalPath: '/verify',
    noIndex: true,
  });

  const { profile, isAdmin, updateLocalProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [regNoInput, setRegNoInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (profile?.isVerified && profile.registrationNumber) {
    return <Navigate to="/dashboard" replace />;
  }

  const normalized = normalizeRegistrationNumber(regNoInput);
  const formatValid = normalized.length === 0 || isValidVitRegistrationNumber(normalized);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRegistrationNumber(regNoInput);

    if (!cleaned) {
      setError('Please enter a VIT Registration Number.');
      return;
    }

    if (!isValidVitRegistrationNumber(cleaned)) {
      setError(
        'Invalid VIT Registration Number format. Expected format such as 23MID0283 or 25BBA0017.'
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const response = await api.verifyStudent(cleaned);
      updateLocalProfile(response.user);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <BrandLogo size="sm" subtitle="Student Attendance Lookup" />
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Admin Portal
              </button>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <IconLogout className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-12">
        <div className="card-padded w-full p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Student Attendance Lookup
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">
            Welcome to NSS EXC Attendance Portal.
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Enter any VIT Registration Number to view NSS EXC credit hours and attendance.
          </p>

          <div className="mt-5 rounded-lg border border-line bg-canvas px-4 py-3 text-xs text-muted">
            <span className="text-subtle">Signed-In VIT Email: </span>
            <span className="font-mono font-medium text-ink">{profile?.email}</span>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <AlertBanner
                variant="error"
                title="Lookup Failed"
                message={error}
                onDismiss={() => setError(null)}
              />
            )}

            <div>
              <label htmlFor="registrationNumber" className="label-text">
                VIT Registration Number
              </label>
              <input
                id="registrationNumber"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={12}
                placeholder="23MID0283"
                value={regNoInput}
                onChange={(e) => {
                  setRegNoInput(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
                className={`input-field font-mono text-base uppercase tracking-wider ${
                  !formatValid ? 'border-warning focus:border-warning' : ''
                }`}
                required
              />
              {!formatValid && (
                <p className="mt-1.5 text-xs text-warning">
                  Format: 2 digits + 3 letters + 4 digits (e.g., 23MID0283, 25BBA0017).
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !normalized}
              className="btn-primary w-full py-3 text-sm font-medium"
            >
              {submitting ? (
                <>
                  <IconSpinner className="h-4 w-4" />
                  <span>Loading Attendance…</span>
                </>
              ) : (
                <>
                  <span>View Attendance</span>
                  <IconArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 border-t border-line pt-5 text-xs leading-relaxed text-subtle">
            From your signed-in VIT Google account, you can check your own or any other NSS
            student&rsquo;s EXC credit hours by entering their registration number at any time.
          </p>
        </div>
      </main>
    </div>
  );
}
