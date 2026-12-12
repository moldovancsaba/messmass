// components/LogoImage.tsx
// WHAT: A logo image that shows the standard circle-with-initial when there is no logo or the logo cannot be loaded.
// WHY: One rule for every surface (owner 2026-12-12); see lib/logoFallback.ts.
'use client';

import React, { useEffect, useState } from 'react';
import { fallbackLogoSrc, type LogoKind } from '@/lib/logoFallback';

type LogoImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src?: string | null;
  /** Name the initial is taken from; also the default alt text. */
  name?: string | null;
  /** What the stand-in looks like: partner = circle (default), club = shield, brand = rounded square. */
  kind?: LogoKind;
  /** A club's sport, so the stand-in takes the sport's colour. */
  sport?: string | null;
};

export default function LogoImage({ src, name, kind, sport, alt, onError, ...rest }: LogoImageProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const shown = !src || !src.trim() || failed ? fallbackLogoSrc(name, { kind, sport }) : src;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...rest}
      src={shown}
      alt={alt ?? (name ? `${name} logo` : 'Logo')}
      onError={(e) => {
        setFailed(true);
        onError?.(e);
      }}
    />
  );
}
