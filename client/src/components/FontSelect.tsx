/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

import { useEffect, useState } from 'react';
import { api, SystemFontsResponse } from '../api';

const FALLBACK_FONTS: SystemFontsResponse = {
  recommended: {
    serif: ['Baskerville', 'Georgia', 'Palatino', 'Hoefler Text', 'Athelas', 'Iowan Old Style', 'Charter', 'Times New Roman'],
    sans: ['Helvetica Neue', 'Avenir Next', 'Gill Sans', 'Optima', 'Futura', 'Arial'],
    mono: ['Menlo', 'Courier New', 'American Typewriter'],
  },
  system: [],
};

let cachedFontsPromise: Promise<SystemFontsResponse> | null = null;
function fetchSystemFontsOnce(): Promise<SystemFontsResponse> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = api.listSystemFonts().catch(() => FALLBACK_FONTS);
  }
  return cachedFontsPromise;
}

interface FontSelectProps {
  value: string;
  onChange: (fontFamily: string) => void;
  showSpecimen?: boolean;
}

export function FontSelect({ value, onChange, showSpecimen = true }: FontSelectProps) {
  const [fonts, setFonts] = useState<SystemFontsResponse>(FALLBACK_FONTS);

  useEffect(() => {
    void fetchSystemFontsOnce().then(setFonts);
  }, []);

  const allKnown = new Set([
    ...fonts.recommended.serif,
    ...fonts.recommended.sans,
    ...fonts.recommended.mono,
    ...fonts.system,
  ]);

  const currentVal = value || 'Baskerville';
  const hasCustomCurrent = !allKnown.has(currentVal);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <select className="select" value={currentVal} onChange={(e) => onChange(e.target.value)}>
        {hasCustomCurrent && <option value={currentVal}>{currentVal} (Current)</option>}
        <optgroup label="Book Serif Fonts">
          {fonts.recommended.serif.map((f) => (
            <option key={`serif-${f}`} value={f} style={{ fontFamily: `"${f}", Georgia, serif` }}>
              {f}
            </option>
          ))}
        </optgroup>
        <optgroup label="Clean Sans-Serif Fonts">
          {fonts.recommended.sans.map((f) => (
            <option key={`sans-${f}`} value={f} style={{ fontFamily: `"${f}", sans-serif` }}>
              {f}
            </option>
          ))}
        </optgroup>
        <optgroup label="Monospace Fonts">
          {fonts.recommended.mono.map((f) => (
            <option key={`mono-${f}`} value={f} style={{ fontFamily: `"${f}", monospace` }}>
              {f}
            </option>
          ))}
        </optgroup>
        {fonts.system.length > 0 && (
          <optgroup label="All Installed System Fonts">
            {fonts.system.map((f) => (
              <option key={`sys-${f}`} value={f}>
                {f}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {showSpecimen && (
        <div
          className="font-select-preview"
          style={{ fontFamily: `"${currentVal.replace(/"/g, '')}", Georgia, serif` }}
        >
          Aa Bb Cc 123 — The quick brown fox
        </div>
      )}
    </div>
  );
}
