import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const CONSENT_STORAGE_KEY = 'nss_exc_consent_v1';

export type ConsentChoice = 'essential' | 'all';

interface StoredConsent {
  choice: ConsentChoice;
  updatedAt: string;
}

function readConsent(): StoredConsent | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConsent>;
    if (parsed.choice === 'essential' || parsed.choice === 'all') {
      return { choice: parsed.choice, updatedAt: parsed.updatedAt ?? '' };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveConsent(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ choice, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Lightweight, non-intrusive cookie & advertising preference banner rendered ONLY
 * on public informational pages (never on authenticated student dashboards or admin pages).
 * Does not load any third-party advertising scripts unless explicitly configured later.
 */
export function ConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const existing = readConsent();
    if (!existing) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const handleChoice = (choice: ConsentChoice) => {
    saveConsent(choice);
    setVisible(false);
  };

  return (
    <aside
      aria-label="Cookie and privacy preferences"
      className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-4xl rounded-xl border border-line bg-surface/95 p-4 shadow-elevated backdrop-blur sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="text-xs leading-relaxed text-muted">
          This site uses essential browser storage for authentication and fast navigation, and may
          use cookies for advertising measurement if public-page advertisements are enabled. Review
          our{' '}
          <Link to="/privacy" className="font-medium text-forest underline underline-offset-2">
            Privacy Policy
          </Link>{' '}
          for details.
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleChoice('essential')}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            Essential Only
          </button>
          <button
            type="button"
            onClick={() => handleChoice('all')}
            className="btn-primary px-3 py-1.5 text-xs"
          >
            Accept All
          </button>
        </div>
      </div>
    </aside>
  );
}
