import { IconSpinner } from './Icons';

interface LoadingScreenProps {
  message?: string;
  fullPage?: boolean;
}

export function LoadingScreen({
  message = 'Loading…',
  fullPage = true,
}: LoadingScreenProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 text-subtle ${
        fullPage ? 'min-h-screen bg-canvas' : 'py-16'
      }`}
      role="status"
      aria-live="polite"
    >
      <IconSpinner className="h-6 w-6 text-forest" />
      <p className="text-sm font-medium text-subtle">{message}</p>
    </div>
  );
}
