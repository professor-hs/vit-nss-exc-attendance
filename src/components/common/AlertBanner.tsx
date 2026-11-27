import { IconAlert, IconCheck, IconClose } from './Icons';

interface AlertBannerProps {
  variant: 'error' | 'success' | 'warning' | 'info';
  title?: string;
  message: string;
  onDismiss?: () => void;
}

const variantConfig = {
  error: 'border-danger-border bg-danger-bg text-danger',
  success: 'border-sage-border bg-sage text-forest-dark',
  warning: 'border-warning-border bg-warning-bg text-warning',
  info: 'border-line bg-surface text-ink',
};

export function AlertBanner({ variant, title, message, onDismiss }: AlertBannerProps) {
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${variantConfig[variant]}`}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      {variant === 'success' ? (
        <IconCheck className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <IconAlert className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <p className={title ? 'mt-0.5' : ''}>{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <IconClose className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
