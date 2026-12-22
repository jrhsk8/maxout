/** A small flag. The size is set in the markup so the page doesn't jump when it loads. */

import { useEffect, useState } from 'react';

import { COUNTRIES, hasFlag, loadFlagUrl } from './countries.js';

export interface CountryFlagProps {
  /** ISO alpha-2 country code, or null for "no flag". */
  code: string | null;
  /** Accessible label, usually the country's name. */
  label?: string;
  large?: boolean;
}

/** A small country flag; renders nothing without a known code. */
export function CountryFlag({ code, label, large = false }: CountryFlagProps) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    const pending = code ? loadFlagUrl(code) : null;
    if (pending) {
      pending.then((resolved) => {
        if (alive) setUrl(resolved);
      });
    }
    return () => {
      alive = false;
    };
  }, [code]);
  if (!code || !hasFlag(code)) return null;
  const className = large ? 'country-flag country-flag-lg' : 'country-flag';
  if (!url) {
    return <span className={`${className} country-flag-loading`} aria-hidden="true" />;
  }
  const name = label ?? COUNTRIES.find((c) => c.code === code.toUpperCase())?.name ?? code;
  return (
    <img
      className={className}
      src={url}
      alt={name}
      width={640}
      height={480}
      loading="lazy"
      decoding="async"
    />
  );
}
