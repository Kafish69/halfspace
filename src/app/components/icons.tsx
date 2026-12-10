import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, ...p });

export const Logo = (p: P) => (
  <svg viewBox="0 0 256 256" {...p} aria-hidden>
    <rect width="256" height="256" rx="60" fill="#0C0D0F" />
    <g transform="translate(36.86 36.86) scale(0.712)">
      <polygon points="96,140 160,123 160,155 96,172" fill="#F3F0E9" />
      <rect x="56" y="36" width="48" height="184" rx="24" fill="#FF6B4A" />
      <rect x="152" y="36" width="48" height="184" rx="24" fill="#F3F0E9" />
    </g>
  </svg>
);

export const IconToday = (p: P) => (<svg {...base(p)}><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" /></svg>);
export const IconExplore = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="8.5" /><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z" /></svg>);
export const IconStats = (p: P) => (<svg {...base(p)}><path d="M5 20V11M12 20V4M19 20v-6" /></svg>);
export const IconTrophy = (p: P) => (<svg {...base(p)}><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" /></svg>);
export const IconMore = (p: P) => (<svg {...base(p)}><circle cx="12" cy="7.5" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></svg>);
export const IconSearch = (p: P) => (<svg {...base(p)}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>);
export const IconBell = (p: P) => (<svg {...base(p)}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0" /></svg>);
export const IconStar = (p: P) => (<svg {...base(p)}><path d="m12 3.8 2.5 5.1 5.6.8-4.1 4 1 5.6-5-2.6-5 2.6 1-5.6-4.1-4 5.6-.8z" /></svg>);
export const IconSun = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></svg>);
export const IconMoon = (p: P) => (<svg {...base(p)}><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" /></svg>);
export const IconBack = (p: P) => (<svg {...base(p)}><path d="M15 5l-7 7 7 7" /></svg>);
export const IconChevron = (p: P) => (<svg {...base(p)}><path d="m9 6 6 6-6 6" /></svg>);
export const IconInfo = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>);
export const IconShare = (p: P) => (<svg {...base(p)}><path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></svg>);
export const IconClock = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>);
export const IconNews = (p: P) => (<svg {...base(p)}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M7.5 9h9M7.5 12.5h9M7.5 16h5" /></svg>);
export const IconSwap = (p: P) => (<svg {...base(p)}><path d="M7 7h12l-3-3M17 17H5l3 3" /></svg>);
export const IconGlobe = (p: P) => (<svg {...base(p)}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.5 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.5-3.5-8.5s1-5.9 3.5-8.5z" /></svg>);
export const IconBall = (p: P) => (<svg viewBox="0 0 24 24" {...p}><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="m12 8.2 3.2 2.3-1.2 3.8h-4l-1.2-3.8z" fill="currentColor" /></svg>);
export const IconSub = (p: P) => (<svg {...base(p)} strokeWidth={2}><path d="M8 4v16M8 4 5 7M8 4l3 3" stroke="var(--win)" /><path d="M16 20V4M16 20l-3-3M16 20l3-3" stroke="var(--loss)" /></svg>);
export const IconCalendar = IconToday;
