/** Pick your flag. It lists names, because loading 250 flags is slow. */

import { identityCopy } from '../copy/identity.js';
import { COUNTRIES } from './countries.js';
import { CountryFlag } from './CountryFlag.js';

export interface CountryPickerProps {
  country: string | null;
  onChange: (code: string | null) => void;
}

export function CountryPicker({ country, onChange }: CountryPickerProps) {
  const selected = country ? country.toUpperCase() : null;
  return (
    <div className="identity-field">
      <div className="field-label">{identityCopy.flagHeading}</div>
      <div className="country-select-row">
        <CountryFlag code={selected} large />
        <select
          className="duel-select"
          aria-label={identityCopy.flagHeading}
          value={selected ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">{identityCopy.noFlagOption}</option>
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <p className="identity-hint">{identityCopy.flagHint}</p>
    </div>
  );
}
