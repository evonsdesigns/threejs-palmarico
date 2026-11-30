import React, { useState } from "react";

export const maxWage = 50;
const columns = 10;

/**
 * Wage control in the style of a pile of coins: one coin per dollar a month, 50 in
 * five rows. Click a coin to pay up to it; hover previews; arrow keys step by $1,
 * Page Up/Down by a row of $10, Home/End to the limits.
 */
const WageCoins: React.FC<{ wage: number; onChange: (wage: number) => void; disabled?: boolean }> = ({ wage, onChange, disabled }) => {
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? wage;
  const set = (next: number) => {
    const clamped = Math.max(1, Math.min(maxWage, next));
    if (clamped !== wage) onChange(clamped);
  };
  const keys: Record<string, number> = {
    ArrowRight: wage + 1, ArrowUp: wage + 1, ArrowLeft: wage - 1, ArrowDown: wage - 1,
    PageUp: wage + columns, PageDown: wage - columns, Home: 1, End: maxWage,
  };
  return (
    <div className="wage-coins">
      <div className="wage-coins__grid" role="slider" tabIndex={disabled ? -1 : 0} aria-label="Monthly wage per worker"
        aria-valuemin={1} aria-valuemax={maxWage} aria-valuenow={wage} aria-valuetext={`$${wage} a month`} aria-disabled={disabled || undefined}
        onMouseLeave={() => setPreview(null)}
        onKeyDown={(event) => {
          if (disabled || !(event.key in keys)) return;
          event.preventDefault();
          set(keys[event.key]);
        }}>
        {Array.from({ length: maxWage }, (_, index) => {
          const amount = index + 1;
          const lit = amount <= shown;
          const changing = preview !== null && lit !== amount <= wage;
          return <span key={amount} title={`$${amount}`}
            className={`wage-coins__coin${lit ? " wage-coins__coin--lit" : ""}${changing ? " wage-coins__coin--preview" : ""}`}
            onMouseEnter={() => { if (!disabled) setPreview(amount); }}
            onClick={() => { if (!disabled) set(amount); }} />;
        })}
      </div>
      <div className="wage-coins__label" aria-hidden="true">
        <span className="wage-coins__title">Wages</span>
        <strong>${shown}</strong>
        <span>a month</span>
      </div>
    </div>
  );
};

export default WageCoins;
