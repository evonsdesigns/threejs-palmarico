import React, { useId } from "react";
import { camouflage, camouflageBlotches, citizenAppearance } from "../logic/citizen-appearance";
import type { BuildingType } from "../logic/game";
import type { LifeStage } from "../logic/households";

const CitizenSilhouette: React.FC<{ citizenId: number; profession?: BuildingType; stage?: LifeStage }> = ({ citizenId, profession, stage = "adult" }) => {
  const appearance = citizenAppearance(citizenId, profession);
  const print = useId();
  const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;
  const cloth = (color: number) => color === camouflage ? `url(#${print})` : hex(color);
  const skin = hex(appearance.skin);
  const shirt = cloth(appearance.shirt);
  const trousers = appearance.wearsSkirt && appearance.barefoot ? skin : cloth(appearance.trousers);
  const cap = appearance.cap === null ? null : cloth(appearance.cap);
  return (
    <svg viewBox="0 0 28 44" aria-hidden="true">
      {appearance.shirt === camouflage && <pattern id={print} width="7" height="8" patternUnits="userSpaceOnUse">
        <path d="M0 0h7v8H0Z" fill={hex(camouflage)} />
        <path d="M0 1c2-1 3 0 3 1S1 4 0 3Zm4 3c1-1 3-1 3 1s-3 2-3 1Z" fill={hex(camouflageBlotches[0])} />
        <path d="M4 1c1-1 2 0 2 1S4 3 4 2ZM1 5c1 0 2 1 1 2S0 6 1 5Z" fill={hex(camouflageBlotches[1])} />
        <path d="M3 3h1l1 1H3Zm0 4h2v1H4Z" fill={hex(camouflageBlotches[2])} />
      </pattern>}
      <g transform={stage === "child" ? "translate(3.5 11) scale(0.75)" : undefined}>
      <path d="m9 16-5 13 3 1 4-10h6l4 10 3-1-5-13Z" fill={skin} />
      <path d="M10 28 9 40h4l1-11 1 11h4l-1-12Z" fill={trousers} />
      <path d="M9 39h4v3H8v-2Zm6 0h4l1 3h-5Z" fill={appearance.barefoot ? skin : "#302b25"} />
      <path d="M9 15h10l2 9-4 1H11l-4-1Z" fill={shirt} />
      {appearance.wearsSkirt && <path d="m10 23-3 10h14l-3-10Z" fill={shirt} />}
      <path d="M12 12h4v5h-4Z" fill={skin} />
      <ellipse cx="14" cy="9" rx="4" ry="5" fill={skin} />
      <path d="M10 10C7 1 21 1 18 10l-1-4-6 1Z" fill={stage === "elder" ? "#bdb8ae" : "#30251e"} />
      {cap && <><path d="M9.6 6.6C9.4 1 18.6 1 18.4 6.6Z" fill={cap} /><path d="M17 5.6h5.4c.6.9-.4 1.4-1.4 1.4h-4Z" fill={cap} />{appearance.cap !== camouflage && <path d="M12.4 3.2h3.2v2.6h-3.2Z" fill="#eee3c5" />}</>}
      {appearance.hat && <g fill="#cbb475"><path d="m9 5 1-4h8l1 4Z" /><ellipse cx="14" cy="5.5" rx="9.5" ry="1.7" /><path d="M10 3h8v1H10Z" fill="#76513a" /></g>}
      </g>
    </svg>
  );
};

export default CitizenSilhouette;
