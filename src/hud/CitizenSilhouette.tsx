import React from "react";
import { citizenAppearance } from "../logic/citizen-appearance";
import type { BuildingType } from "../logic/game";
import type { LifeStage } from "../logic/households";

const CitizenSilhouette: React.FC<{ citizenId: number; profession?: BuildingType; stage?: LifeStage }> = ({ citizenId, profession, stage = "adult" }) => {
  const appearance = citizenAppearance(citizenId, profession);
  const skin = `#${appearance.skin.toString(16).padStart(6, "0")}`;
  const shirt = `#${appearance.shirt.toString(16).padStart(6, "0")}`;
  return (
    <svg viewBox="0 0 28 44" aria-hidden="true">
      <g transform={stage === "child" ? "translate(3.5 11) scale(0.75)" : undefined}>
      <path d="m9 16-5 13 3 1 4-10h6l4 10 3-1-5-13Z" fill={skin} />
      <path d="M10 28 9 40h4l1-11 1 11h4l-1-12Z" fill="#4d463a" />
      <path d="M9 39h4v3H8v-2Zm6 0h4l1 3h-5Z" fill="#302b25" />
      <path d="M9 15h10l2 9-4 1H11l-4-1Z" fill={shirt} />
      {appearance.skirt && <path d="m10 23-3 10h14l-3-10Z" fill={shirt} />}
      <path d="M12 12h4v5h-4Z" fill={skin} />
      <ellipse cx="14" cy="9" rx="4" ry="5" fill={skin} />
      <path d="M10 10C7 1 21 1 18 10l-1-4-6 1Z" fill={stage === "elder" ? "#bdb8ae" : "#30251e"} />
      {appearance.hat && <g fill="#cbb475"><path d="m9 5 1-4h8l1 4Z" /><ellipse cx="14" cy="5.5" rx="8" ry="1.5" /><path d="M10 3h8v1H10Z" fill="#76513a" /></g>}
      </g>
    </svg>
  );
};

export default CitizenSilhouette;
