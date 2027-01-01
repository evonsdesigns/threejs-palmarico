import React from "react";
import "./desk.css";

/** El Presidente's desk, seen from above, with a few of his things on it. */
const Desk: React.FC<{ hint?: string; onBack?: () => void; children: React.ReactNode }> = ({ hint, onBack, children }) => (
  <div className="desk">
    <svg className="desk__grain" aria-hidden="true">
      <filter id="wood"><feTurbulence type="fractalNoise" baseFrequency=".0035 .07" numOctaves="4" seed="11" />
        <feColorMatrix values="0 0 0 0 .1  0 0 0 0 .03  0 0 0 0 0  1.9 0 0 0 -.62" /></filter>
      <rect width="100%" height="100%" filter="url(#wood)" />
    </svg>
    <div className="desk__postcards" aria-hidden="true"><div /><div><i /><span>Querida Inés,<br />the sea is warm and<br />the people wave when<br />the car goes by…</span></div></div>
    <svg className="desk__watch" viewBox="0 0 120 140" aria-hidden="true">
      <circle cx="60" cy="14" r="10" fill="none" stroke="#b98a35" strokeWidth="5" /><path d="M53 20h14v12H53z" fill="#8a5f1f" />
      <circle cx="60" cy="82" r="52" fill="#9a6d27" /><circle cx="60" cy="82" r="47" fill="#d9b25f" /><circle cx="60" cy="82" r="42" fill="#efe6cb" />
      {Array.from({ length: 12 }, (_, hour) => <text key={hour} x={60 + Math.sin((hour + 1) * Math.PI / 6) * 34} y={86 - Math.cos((hour + 1) * Math.PI / 6) * 34} textAnchor="middle" fontSize="11" fontFamily="Georgia, serif" fill="#3a2c18">{hour + 1}</text>)}
      <path d="m60 82-16-14M60 82l5 27" stroke="#2b2013" strokeWidth="3" strokeLinecap="round" /><circle cx="60" cy="82" r="3" fill="#2b2013" />
    </svg>
    <div className="desk__stage">{children}</div>
    <p className="desk__hint" aria-live="polite">{hint}</p>
    {onBack && <button type="button" className="desk__back" onClick={onBack}>Back</button>}
  </div>
);

const scatter = (index: number) => Math.abs(Math.sin(index * 127.1 + 3.7) * 43758.5453) % 1;
const fringe = Array.from({ length: 190 }, (_, index) => {
  const x = index / 190 * 1000 + scatter(index) * 5;
  const length = 26 + scatter(index + 300) * 26;
  const lean = (scatter(index + 600) - 0.5) * 16;
  return { d: `M${x.toFixed(1)} 0q${(lean * -0.6).toFixed(1)} ${(length / 2).toFixed(1)} ${lean.toFixed(1)} ${length.toFixed(1)}`, color: ["#5d5138", "#8d7e5b", "#b5a67d", "#3d3424"][index % 4] };
});

/** A canvas map hung from a woven band, for the settings pinned on it. */
export const Scroll: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <section className="scroll" aria-label={label}>
    <div className="scroll__band" aria-hidden="true"><i /></div>
    <svg className="scroll__fringe" viewBox="0 0 1000 54" preserveAspectRatio="none" aria-hidden="true">
      {fringe.map(({ d, color }) => <path key={d} d={d} stroke={color} strokeWidth="2.4" fill="none" />)}
    </svg>
    <div className="scroll__paper">{children}</div>
  </section>
);

export const Stamp: React.FC<{ onClick: () => void; label?: string }> = ({ onClick, label }) => (
  <button type="button" className="stamp" onClick={onClick} aria-label={label}>OK</button>
);

interface PinProps { label: string; stops: number; value: number; detail: string; onChange: (value: number) => void; onHint: (hint: string) => void; disabled?: boolean; vertical?: boolean; hideLabel?: boolean }

/** A scale with a pin stuck in one of its stops. */
export const PinScale: React.FC<PinProps> = ({ label, stops, value, detail, onChange, onHint, disabled, vertical }) => (
  <label className={`pin-scale${vertical ? " pin-scale--vertical" : ""}${disabled ? " is-disabled" : ""}`} onPointerEnter={() => onHint(detail)} onPointerLeave={() => onHint("")}>
    <span className="pin-scale__track">
      <span className="pin-scale__dots" aria-hidden="true">{Array.from({ length: stops }, (_, index) => <i key={index} />)}</span>
      <input type="range" min={0} max={stops - 1} step={1} value={value} disabled={disabled} aria-valuetext={detail}
        onFocus={() => onHint(detail)} onBlur={() => onHint("")} onChange={(event) => onChange(Number(event.target.value))} />
    </span>
    <span className="pin-scale__label">{label}</span>
  </label>
);

/** A boxed list with a pin beside the chosen line. */
export function PinList<Id extends string>({ label, options, value, onChange, onHint }: {
  label: string; options: readonly { id: Id; label: string; detail: string }[]; value: Id; onChange: (id: Id) => void; onHint: (hint: string) => void;
}) {
  return (
    <fieldset className="pin-list">
      <legend>{label}</legend>
      {options.map((option) => <label key={option.id} onPointerEnter={() => onHint(option.detail)} onPointerLeave={() => onHint("")}>
        <input type="radio" name={label} checked={option.id === value} onChange={() => onChange(option.id)} onFocus={() => onHint(option.detail)} onBlur={() => onHint("")} />
        <i aria-hidden="true" />{option.label}
      </label>)}
    </fieldset>
  );
}

export default Desk;
