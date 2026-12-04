import React from 'react';
import logoUrl from '../assets/imb_b.svg';

interface ImssBienestarLogoProps {
  className: string;
  decorative?: boolean;
}

export const ImssBienestarLogo: React.FC<ImssBienestarLogoProps> = ({ className, decorative = false }) => (
  <span
    role={decorative ? undefined : 'img'}
    aria-label={decorative ? undefined : 'IMSS Bienestar'}
    aria-hidden={decorative || undefined}
    className={`block aspect-[47/12] shrink-0 bg-current ${className}`}
    style={{
      maskImage: `url("${logoUrl}")`,
      maskRepeat: 'no-repeat',
      maskPosition: 'center',
      maskSize: 'contain',
      WebkitMaskImage: `url("${logoUrl}")`,
      WebkitMaskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center',
      WebkitMaskSize: 'contain',
    }}
  />
);
