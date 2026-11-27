import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
}

const sizeMap = {
  sm: 'h-8 w-8',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
};

export function BrandLogo({
  size = 'md',
  showText = true,
  subtitle = 'VIT Vellore · NSS EXC',
}: BrandLogoProps) {
  const configuredUrl =
    (import.meta.env.VITE_NSS_LOGO_URL as string | undefined) || '/nss-emblem.svg';
  const [imgSrc, setImgSrc] = useState(configuredUrl);

  return (
    <div className="flex items-center gap-3">
      <div
        className={`${sizeMap[size]} shrink-0 overflow-hidden rounded-full border border-line bg-forest flex items-center justify-center`}
      >
        <img
          src={imgSrc}
          alt="National Service Scheme Emblem"
          className="h-full w-full object-contain"
          onError={() => {
            if (imgSrc !== '/nss-emblem.svg') {
              setImgSrc('/nss-emblem.svg');
            }
          }}
        />
      </div>

      {showText && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-ink">
            Service to the Society
          </p>
          {subtitle && <p className="truncate text-xs text-subtle">{subtitle}</p>}
        </div>
      )}
    </div>
  );
}
