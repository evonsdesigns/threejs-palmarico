import React from "react";

export interface PortraitLook {
  hair: "swept" | "short" | "bald" | "curls" | "bun" | "long";
  beard?: "full" | "goatee" | "stubble";
  moustache?: boolean;
  hat?: "beret" | "cap";
  glasses?: boolean;
  woman?: boolean;
}

const hair: Record<PortraitLook["hair"], { back?: string; front: string }> = {
  swept: { front: "M58 92C50 54 70 26 104 26c38 0 54 26 46 68-4-14-8-24-16-30-20 4-44-2-54-8-8 8-18 20-22 36Z" },
  short: { front: "M60 88C54 54 74 32 102 32c32 0 48 22 42 56-3-10-6-16-12-22-18-4-42-4-58 0-6 6-11 12-14 22Z" },
  bald: { front: "M60 98c-4-8-4-16-1-24 2 8 4 14 7 17Zm84 0c4-8 4-16 1-24-2 8-4 14-7 17Z" },
  curls: { back: "M50 120C34 96 40 40 74 30c28-16 66-4 78 24 12 24 8 50-2 68Z", front: "M58 90c-4-16 6-34 20-38 10-12 34-10 42 2 16 2 28 18 26 36-8-4-10-14-18-18-8 4-16 0-22-6-8 8-18 8-26 6-10 2-16 10-22 18Z" },
  bun: { back: "M82 30a20 17 0 1 1 42 0 20 17 0 0 1-42 0Z", front: "M58 96C50 56 70 32 102 32s52 24 44 64c-6-20-20-36-44-42-24 6-38 22-44 42Z" },
  long: { back: "M50 156C36 96 44 30 102 28c58 2 66 68 52 128-10 8-22 8-30 2H80c-8 6-20 6-30-2Z", front: "M58 98C52 58 72 34 100 34c30 0 50 22 46 64-8-22-22-34-52-40-14 8-28 20-36 40Z" },
};

/** A pencil sketch of El Presidente, as the papers print it. */
const LeaderPortrait: React.FC<{ look: PortraitLook; name: string }> = ({ look, name }) => {
  const { back, front } = hair[look.hair];
  return (
    <svg viewBox="0 0 204 210" role="img" aria-label={name} className="leader-portrait">
      <defs>
        <filter id="pencil" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="3" seed="4" result="grain" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="5" />
        </filter>
        <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 1h4" stroke="#2c211a" strokeWidth="1" /></pattern>
        <pattern id="hatch-fine" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-52)"><path d="M0 1h4" stroke="#40312a" strokeWidth=".55" /></pattern>
        <radialGradient id="newsprint" cx=".42" cy=".4"><stop offset=".3" stopColor="#efe4dc" /><stop offset="1" stopColor="#c9b7ab" /></radialGradient>
        <linearGradient id="skin" x1="0" x2="1"><stop offset="0" stopColor="#e9dcd1" /><stop offset=".55" stopColor="#d6c3b5" /><stop offset="1" stopColor="#8d776a" /></linearGradient>
      </defs>
      <path fill="url(#newsprint)" d="M0 0h204v210H0z" />
      <g filter="url(#pencil)" stroke="#2c211a" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0 70 46 20M0 110 40 66M164 30l40 50M160 64l44 56M8 160l30-34" stroke="#8b796d" strokeWidth=".7" opacity=".6" />
        {back && <><path d={back} fill="#3d2e25" /><path d={back} fill="url(#hatch)" stroke="none" /></>}
        <path d="M12 210c4-26 30-34 62-42h56c34 8 58 16 62 42Z" fill={look.hat === "cap" ? "#8a7c66" : "#b5a393"} strokeWidth="1.6" />
        <path d="M12 210c4-26 30-34 62-42h56c34 8 58 16 62 42Z" fill="url(#hatch-fine)" stroke="none" />
        <path d="M80 134v34c10 14 36 14 46 0v-34Z" fill="#c3ad9d" strokeWidth="1.2" /><path d="M80 140c14 18 34 18 46 2v20c-12 8-34 6-46-22Z" fill="url(#hatch)" stroke="none" />
        {look.woman ? <path d="M74 168c10 22 48 22 58 0" fill="none" strokeWidth="1.4" /> : <path d="m78 164-12 12 24 20 12-14 14 14 22-20-12-12c-10 14-36 14-48 0Z" fill="#dccdbf" strokeWidth="1.5" />}
        <path d="M58 88c-8-4-12 2-10 12s6 16 12 14m86-26c8-4 12 2 10 12s-6 16-12 14" fill="#c9b3a3" strokeWidth="1.3" />
        <path d={look.woman ? "M60 78c0-36 84-36 84 0 2 34-6 60-24 74-10 8-26 8-36 0-18-14-26-40-24-74Z" : "M58 78c0-38 88-38 88 0 1 30-3 54-16 70-14 16-42 16-56 0-13-16-17-40-16-70Z"} fill="url(#skin)" strokeWidth="1.8" />
        <path d="M126 62c12 30 8 62-12 92 18-4 28-24 30-54 1-16-4-30-18-38ZM74 122c2 12 6 20 14 28-10-4-16-14-14-28Z" fill="url(#hatch-fine)" stroke="none" />
        <path d="M68 84c6-5 16-6 24-2M112 82c8-4 18-3 24 2" fill="none" strokeWidth={look.woman ? 2 : 4} />
        <path d="M70 95c5-6 15-6 20 0-6 4-14 4-20 0Zm44 0c5-6 15-6 20 0-6 4-14 4-20 0Z" fill="#f3ebe3" strokeWidth={look.woman ? 1.8 : 1.1} />
        <circle cx="80" cy="94" r="3.3" fill="#20160f" /><circle cx="124" cy="94" r="3.3" fill="#20160f" />
        <path d="M70 102c6 3 14 3 19 0m26 0c6 3 14 3 19 0M104 90c-1 12-6 20-8 26 4 5 12 5 16 0M92 117c-3-1-3-5 0-7m22 7c3-1 3-5 0-7M84 116c-4 4-7 8-8 12m46-12c5 4 8 8 9 12" fill="none" strokeWidth="1.2" />
        <path d={look.woman ? "M90 134c6-5 9-4 13-2 4-2 7-3 13 2-8 8-18 8-26 0Zm0 0h26" : "M88 134c9-3 21-3 30 0-8 5-22 5-30 0Zm0 0h30"} fill={look.woman ? "#8f6a5f" : "#b08f80"} strokeWidth="1.1" />
        {look.beard === "full" && <><path d="M58 98c2 34 10 62 44 64 34-2 42-30 44-64-6 12-8 20-14 26-8-6-16-6-30-5-14-1-22-1-30 5-6-6-8-14-14-26Zm28 36c8-5 24-5 32 0-6 8-26 8-32 0Z" fillRule="evenodd" fill="#4a392e" /><path d="M58 98c2 34 10 62 44 64 34-2 42-30 44-64-6 12-8 20-14 26-8-6-16-6-30-5-14-1-22-1-30 5-6-6-8-14-14-26Zm28 36c8-5 24-5 32 0-6 8-26 8-32 0Z" fillRule="evenodd" fill="url(#hatch)" stroke="none" /></>}
        {look.beard === "goatee" && <path d="M90 142c8-3 18-3 26 0 0 12-6 20-13 21-7-1-13-9-13-21Z" fill="#4a392e" />}
        {look.beard === "stubble" && <path d="M62 116c4 26 18 42 41 42s36-16 40-42c-8 12-16 10-24 10H87c-8 0-17 2-25-10Z" fill="url(#hatch)" stroke="none" opacity=".55" />}
        {look.moustache && <path d="M80 129c6-9 16-10 23-6 7-4 17-3 23 6-8 1-16-1-23-1s-15 2-23 1Z" fill="#3d2e25" />}
        <path d={front} fill="#4a392e" strokeWidth="1.4" /><path d={front} fill="url(#hatch)" stroke="none" />
        {look.glasses && <path d="M66 88h28v11c-4 7-24 7-28 0Zm44 0h28v11c-4 7-24 7-28 0Zm-16 3h16m28 0 8-2M66 91l-8-2" fill="#20160f2e" strokeWidth="2.4" />}
        {look.hat === "beret" && <><path d="M50 70C46 34 78 14 114 18c34 2 50 20 44 44-12-8-28-10-50-8-24 0-42 4-58 16Z" fill="#3a302a" strokeWidth="1.8" /><path d="m100 30 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z" fill="#e6d8c8" strokeWidth=".8" /></>}
        {look.hat === "cap" && <><path d="M46 46c10-26 104-28 114 0 0 10-4 14-12 18H58c-8-4-12-8-12-18Z" fill="#7d7058" strokeWidth="1.8" /><path d="M58 62h90v12H58Z" fill="#3a302a" /><path d="M56 74c24-8 70-8 94 0-16 14-78 14-94 0Z" fill="#20160f" /><circle cx="103" cy="52" r="7" fill="#e6d8c8" /></>}
        {look.woman && <path d="M56 116v5m92-5v5" strokeWidth="5" stroke="#f3ebe3" />}
      </g>
    </svg>
  );
};

export default LeaderPortrait;
