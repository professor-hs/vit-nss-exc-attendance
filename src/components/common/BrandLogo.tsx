import { useState } from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  subtitle?: string;
}

const sizeMap = {
  sm: 'h-9 w-9',
  md: 'h-10 w-10',
  lg: 'h-14 w-14',
};

export function BrandLogo({
  size = 'md',
  showText = true,
  subtitle = 'National Service Scheme · EXC',
}: BrandLogoProps) {
  const configuredUrl =
    (import.meta.env.VITE_NSS_LOGO_URL as string | undefined) || '/nss-emblem.svg';
  const [imgSrc, setImgSrc] = useState(configuredUrl);

  return (
    <div className="flex items-center gap-3">
      <div
        className={`${sizeMap[size]} shrink-0 overflow-hidden rounded-full border border-line bg-white p-0.5 shadow-subtle flex items-center justify-center`}
      >
        <img
          src={imgSrc}
          alt="National Service Scheme Official Emblem"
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
