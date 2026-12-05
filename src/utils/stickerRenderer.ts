import type {StickerCategory, StickerKind} from '../types/editor';

export interface StickerDefinition {
  kind: StickerKind;
  category: StickerCategory;
  label: string;
  aspectRatio: number;
  defaultWidth: number;
  animated: boolean;
  svg: string;
  dataUrl: string;
}

export const STICKER_CATEGORY_TABS: Array<{
  id: StickerCategory;
  label: string;
}> = [
  {id: 'social-cta', label: 'Social CTA'},
  {id: 'trending', label: 'Trending'},
  {id: 'reactions', label: 'Reactions'},
  {id: 'badges-arrows', label: 'Badges & Arrows'},
];

function normalizeStickerSvg(svg: string): {
  svg: string;
  viewWidth: number;
  viewHeight: number;
} {
  const vbMatch = svg.match(/viewBox=["']0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)["']/i);
  const viewWidth = vbMatch ? Number(vbMatch[1]) : 160;
  const viewHeight = vbMatch ? Number(vbMatch[2]) : 100;
  let normalized = svg.replace(
    /<svg\b([^>]*)>/i,
    (full, attrs: string) => {
      if (/\bwidth\s*=/.test(attrs) && /\bheight\s*=/.test(attrs)) {
        return full;
      }
      return `<svg${attrs} width="${viewWidth}" height="${viewHeight}">`;
    }
  );
  normalized = normalized.replace(
    /Plus Jakarta Sans,\s*Arial,\s*sans-serif/g,
    'system-ui, -apple-system, Segoe UI, Arial, sans-serif'
  );
  return {svg: normalized, viewWidth, viewHeight};
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const RAW_STICKERS: Array<Omit<StickerDefinition, 'dataUrl'>> = [
  // ==================== SOCIAL CTA ====================
  {
    kind: 'yt-subscribe',
    category: 'social-cta',
    label: 'Subscribe',
    aspectRatio: 3.35,
    defaultWidth: 0.36,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 335 100">
      <defs>
        <linearGradient id="ytRed" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FF2020"/>
          <stop offset="100%" stop-color="#CC0000"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="268" height="72" rx="36" fill="url(#ytRed)" stroke="#FFFFFF" stroke-width="3.5"/>
      <rect x="22" y="31" width="44" height="38" rx="10" fill="#FFFFFF"/>
      <polygon points="39,40 39,60 56,50" fill="#DC2626"/>
      <text x="166" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="28" letter-spacing="1" fill="#FFFFFF">SUBSCRIBE</text>
      <circle cx="294" cy="50" r="32" fill="#FACC15" stroke="#FFFFFF" stroke-width="3.5"/>
      <path d="M294 31 C285 31 280 38 280 47 V56 L274 62 H314 L308 56 V47 C308 38 303 31 294 31 Z" fill="#18181B"/>
      <path d="M289 64 C290 69 298 69 299 64 Z" fill="#18181B"/>
      <path d="M268 38 Q263 48 268 58" fill="none" stroke="#FEF08A" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M320 38 Q325 48 320 58" fill="none" stroke="#FEF08A" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`,
  },
  {
    kind: 'yt-subscribed',
    category: 'social-cta',
    label: 'Subscribed',
    aspectRatio: 3.25,
    defaultWidth: 0.35,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 325 100">
      <rect x="6" y="14" width="313" height="72" rx="36" fill="#18181B" stroke="#52525B" stroke-width="3.5"/>
      <circle cx="44" cy="50" r="19" fill="#22C55E"/>
      <path d="M35 50 L41 56 L54 43" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="166" y="59" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="800" font-size="25" letter-spacing="0.8" fill="#F4F4F5">SUBSCRIBED</text>
      <path d="M282 34 C275 34 271 39 271 46 V54 L267 59 H297 L293 54 V46 C293 39 289 34 282 34 Z" fill="#FACC15"/>
      <path d="M278 61 C279 65 285 65 286 61 Z" fill="#FACC15"/>
    </svg>`,
  },
  {
    kind: 'follow-plus',
    category: 'social-cta',
    label: 'Follow +',
    aspectRatio: 2.75,
    defaultWidth: 0.3,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 275 100">
      <defs>
        <linearGradient id="igGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F59E0B"/>
          <stop offset="50%" stop-color="#EC4899"/>
          <stop offset="100%" stop-color="#8B5CF6"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="263" height="72" rx="36" fill="url(#igGrad)" stroke="#FFFFFF" stroke-width="3.5"/>
      <circle cx="46" cy="42" r="11" fill="#FFFFFF"/>
      <path d="M28 69 C28 57 64 57 64 69 Z" fill="#FFFFFF"/>
      <text x="148" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="30" fill="#FFFFFF">Follow</text>
      <circle cx="236" cy="50" r="20" fill="#FFFFFF"/>
      <path d="M236 40 V60 M226 50 H246" stroke="#DB2777" stroke-width="5" stroke-linecap="round"/>
    </svg>`,
  },
  {
    kind: 'like-thumb',
    category: 'social-cta',
    label: 'LIKE',
    aspectRatio: 2.4,
    defaultWidth: 0.27,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 100">
      <defs>
        <linearGradient id="likeBlue" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#3B82F6"/>
          <stop offset="100%" stop-color="#1D4ED8"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="228" height="72" rx="36" fill="url(#likeBlue)" stroke="#FFFFFF" stroke-width="3.5"/>
      <rect x="28" y="45" width="12" height="26" rx="3" fill="#93C5FD"/>
      <path d="M43 47 L51 28 C53 23 60 25 59 32 L57 42 H73 C79 42 81 48 78 52 C80 56 79 61 75 63 C77 67 74 71 69 71 H46 C43 71 42 69 42 66 V47 Z" fill="#FDE047" stroke="#FFFFFF" stroke-width="2"/>
      <text x="150" y="61" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="32" letter-spacing="1.5" fill="#FFFFFF">LIKE</text>
    </svg>`,
  },
  {
    kind: 'heart-10k',
    category: 'social-cta',
    label: '10K Hearts',
    aspectRatio: 2.25,
    defaultWidth: 0.26,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 225 100">
      <defs>
        <linearGradient id="rose10k" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FB7185"/>
          <stop offset="100%" stop-color="#E11D48"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="213" height="72" rx="36" fill="url(#rose10k)" stroke="#FFFFFF" stroke-width="3.5"/>
      <path d="M55 72 C55 72 28 54 28 36 C28 27 35 21 43 21 C49 21 53 25 55 29 C57 25 61 21 67 21 C75 21 82 27 82 36 C82 54 55 72 55 72 Z" fill="#FFFFFF"/>
      <text x="148" y="61" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="34" fill="#FFFFFF">10K+</text>
    </svg>`,
  },
  {
    kind: 'double-tap',
    category: 'social-cta',
    label: 'Double Tap',
    aspectRatio: 3.1,
    defaultWidth: 0.34,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 310 100">
      <rect x="6" y="14" width="298" height="72" rx="36" fill="#0F172A" stroke="#F43F5E" stroke-width="3.5"/>
      <circle cx="48" cy="50" r="24" fill="none" stroke="rgba(244,63,94,0.45)" stroke-width="3"/>
      <path d="M48 66 C48 66 28 53 28 40 C28 33 33 28 39 28 C44 28 47 31 48 34 C49 31 52 28 57 28 C63 28 68 33 68 40 C68 53 48 66 48 66 Z" fill="#F43F5E"/>
      <text x="184" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="800" font-size="28" fill="#FFFFFF">Double Tap</text>
    </svg>`,
  },
  {
    kind: 'share-arrow',
    category: 'social-cta',
    label: 'SHARE',
    aspectRatio: 2.45,
    defaultWidth: 0.27,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 245 100">
      <defs>
        <linearGradient id="shareCyan" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#06B6D4"/>
          <stop offset="100%" stop-color="#4F46E5"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="233" height="72" rx="36" fill="url(#shareCyan)" stroke="#FFFFFF" stroke-width="3.5"/>
      <path d="M31 66 C33 49 46 42 62 42 V31 L81 48 L62 65 V54 C50 54 41 58 31 66 Z" fill="#FFFFFF"/>
      <text x="155" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="29" letter-spacing="1" fill="#FFFFFF">SHARE</text>
    </svg>`,
  },
  {
    kind: 'comment-bubble',
    category: 'social-cta',
    label: 'COMMENT',
    aspectRatio: 2.85,
    defaultWidth: 0.32,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 285 100">
      <defs>
        <linearGradient id="cmtGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#10B981"/>
          <stop offset="100%" stop-color="#0F766E"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="273" height="72" rx="36" fill="url(#cmtGrad)" stroke="#FFFFFF" stroke-width="3.5"/>
      <path d="M30 33 H68 C73 33 77 37 77 42 V58 C77 63 73 67 68 67 H46 L34 76 L37 67 H30 C25 67 21 63 21 58 V42 C21 37 25 33 30 33 Z" fill="#FFFFFF"/>
      <circle cx="38" cy="50" r="3.5" fill="#0F766E"/>
      <circle cx="49" cy="50" r="3.5" fill="#0F766E"/>
      <circle cx="60" cy="50" r="3.5" fill="#0F766E"/>
      <text x="174" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="27" letter-spacing="0.8" fill="#FFFFFF">COMMENT</text>
    </svg>`,
  },
  {
    kind: 'link-in-bio',
    category: 'social-cta',
    label: 'Link in Bio',
    aspectRatio: 3.05,
    defaultWidth: 0.34,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 305 100">
      <defs>
        <linearGradient id="bioGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#8B5CF6"/>
          <stop offset="100%" stop-color="#EC4899"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="293" height="72" rx="36" fill="url(#bioGrad)" stroke="#FFFFFF" stroke-width="3.5"/>
      <text x="132" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="28" fill="#FFFFFF">Link in Bio</text>
      <circle cx="258" cy="50" r="22" fill="#FFFFFF"/>
      <path d="M258 37 V58 M249 50 L258 60 L267 50" fill="none" stroke="#9333EA" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },

  // ==================== TRENDING ====================
  {
    kind: 'new-badge',
    category: 'trending',
    label: 'NEW',
    aspectRatio: 2.0,
    defaultWidth: 0.22,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
      <defs>
        <linearGradient id="newLime" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#A3E635"/>
          <stop offset="100%" stop-color="#16A34A"/>
        </linearGradient>
      </defs>
      <rect x="8" y="16" width="184" height="68" rx="18" fill="url(#newLime)" stroke="#FFFFFF" stroke-width="4"/>
      <polygon points="36,30 40,40 50,44 40,48 36,58 32,48 22,44 32,40" fill="#FEF08A"/>
      <polygon points="164,42 167,50 175,53 167,56 164,64 161,56 153,53 161,50" fill="#FEF08A"/>
      <text x="103" y="62" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="38" letter-spacing="2" fill="#052E16">NEW</text>
    </svg>`,
  },
  {
    kind: 'viral-fire',
    category: 'trending',
    label: 'VIRAL',
    aspectRatio: 2.5,
    defaultWidth: 0.28,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 100">
      <defs>
        <linearGradient id="viralGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F97316"/>
          <stop offset="100%" stop-color="#DB2777"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="238" height="72" rx="36" fill="url(#viralGrad)" stroke="#FFFFFF" stroke-width="3.5"/>
      <path d="M48 25 C55 37 68 43 68 58 C68 70 59 78 48 78 C37 78 28 70 28 58 C28 47 35 40 38 34 C40 41 44 43 45 41 C42 33 44 28 48 25 Z" fill="#FDE047"/>
      <path d="M48 47 C53 53 58 58 58 65 C58 72 53 76 48 76 C43 76 38 72 38 65 C38 58 43 53 48 47 Z" fill="#FFFFFF"/>
      <text x="148" y="61" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="33" letter-spacing="2" fill="#FFFFFF">VIRAL</text>
    </svg>`,
  },
  {
    kind: 'hundred-pct',
    category: 'trending',
    label: '100%',
    aspectRatio: 1.45,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 145 100">
      <g transform="rotate(-6 72 50)">
        <text x="72" y="62" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="48" fill="#EF4444" stroke="#FFFFFF" stroke-width="5" paint-order="stroke">100%</text>
        <path d="M18 72 Q72 64 126 71" fill="none" stroke="#EF4444" stroke-width="7" stroke-linecap="round"/>
        <path d="M26 84 Q72 77 118 83" fill="none" stroke="#FACC15" stroke-width="6" stroke-linecap="round"/>
      </g>
    </svg>`,
  },
  {
    kind: 'must-watch',
    category: 'trending',
    label: 'MUST WATCH',
    aspectRatio: 3.05,
    defaultWidth: 0.34,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 305 100">
      <rect x="6" y="14" width="293" height="72" rx="16" fill="#09090B" stroke="#FACC15" stroke-width="4"/>
      <rect x="18" y="28" width="44" height="44" rx="12" fill="#FACC15"/>
      <polygon points="35,38 35,62 53,50" fill="#09090B"/>
      <text x="182" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="27" letter-spacing="1" fill="#FACC15">MUST WATCH</text>
    </svg>`,
  },
  {
    kind: 'wait-for-it',
    category: 'trending',
    label: 'WAIT FOR IT...',
    aspectRatio: 3.25,
    defaultWidth: 0.36,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 325 100">
      <defs>
        <linearGradient id="waitGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#0F172A"/>
          <stop offset="100%" stop-color="#1E293B"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="313" height="72" rx="36" fill="url(#waitGrad)" stroke="#38BDF8" stroke-width="4"/>
      <circle cx="44" cy="50" r="18" fill="#38BDF8"/>
      <path d="M44 40 V51 L51 55" fill="none" stroke="#0F172A" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="186" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="27" letter-spacing="1" fill="#FFFFFF">WAIT FOR IT...</text>
    </svg>`,
  },
  {
    kind: 'part-2',
    category: 'trending',
    label: 'PART 2',
    aspectRatio: 2.25,
    defaultWidth: 0.25,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 225 100">
      <defs>
        <linearGradient id="p2Grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#6366F1"/>
          <stop offset="100%" stop-color="#A855F7"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="213" height="72" rx="20" fill="url(#p2Grad)" stroke="#FFFFFF" stroke-width="3.5"/>
      <rect x="22" y="28" width="14" height="44" rx="4" fill="#EEF2FF"/>
      <rect x="25" y="33" width="8" height="7" fill="#6366F1"/>
      <rect x="25" y="46" width="8" height="7" fill="#6366F1"/>
      <rect x="25" y="59" width="8" height="7" fill="#6366F1"/>
      <text x="128" y="61" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="33" letter-spacing="1.5" fill="#FFFFFF">PART 2</text>
    </svg>`,
  },
  {
    kind: 'live-dot',
    category: 'trending',
    label: 'LIVE',
    aspectRatio: 2.15,
    defaultWidth: 0.23,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 215 100">
      <rect x="6" y="14" width="203" height="72" rx="20" fill="#DC2626" stroke="#FFFFFF" stroke-width="3.5"/>
      <circle cx="48" cy="50" r="16" fill="rgba(255,255,255,0.28)"/>
      <circle cx="48" cy="50" r="9.5" fill="#FFFFFF"/>
      <text x="134" y="61" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="36" letter-spacing="2" fill="#FFFFFF">LIVE</text>
    </svg>`,
  },
  {
    kind: 'sale-offer',
    category: 'trending',
    label: 'SALE / OFFER',
    aspectRatio: 2.35,
    defaultWidth: 0.28,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 235 100">
      <defs>
        <linearGradient id="saleRed" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F43F5E"/>
          <stop offset="100%" stop-color="#B91C1C"/>
        </linearGradient>
      </defs>
      <path d="M22 14 H213 L227 50 L213 86 H22 L8 50 Z" fill="url(#saleRed)" stroke="#FDE047" stroke-width="4" stroke-linejoin="round"/>
      <text x="118" y="47" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="25" letter-spacing="1.5" fill="#FDE047">SPECIAL</text>
      <text x="118" y="75" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="26" letter-spacing="1" fill="#FFFFFF">SALE OFFER</text>
    </svg>`,
  },
  {
    kind: 'top-5',
    category: 'trending',
    label: 'TOP 5',
    aspectRatio: 2.1,
    defaultWidth: 0.24,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 100">
      <defs>
        <linearGradient id="topGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="100%" stop-color="#D97706"/>
        </linearGradient>
      </defs>
      <rect x="6" y="14" width="198" height="72" rx="36" fill="url(#topGold)" stroke="#FFFFFF" stroke-width="3.5"/>
      <path d="M26 62 L24 37 L38 48 L48 33 L58 48 L72 37 L70 62 Z" fill="#78350F"/>
      <text x="135" y="61" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="33" fill="#451A03">TOP 5</text>
    </svg>`,
  },
  {
    kind: 'boom-comic',
    category: 'trending',
    label: 'BOOM!',
    aspectRatio: 1.65,
    defaultWidth: 0.26,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 110">
      <polygon points="90,4 110,24 142,12 138,38 174,44 148,66 168,94 130,86 118,106 90,88 62,106 50,86 12,94 32,66 6,44 42,38 38,12 70,24" fill="#FACC15" stroke="#DC2626" stroke-width="4.5" stroke-linejoin="round"/>
      <text x="90" y="67" text-anchor="middle" font-family="Impact, Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="34" letter-spacing="1.5" fill="#DC2626" stroke="#FFFFFF" stroke-width="3.5" paint-order="stroke">BOOM!</text>
    </svg>`,
  },
  {
    kind: 'speech-bubble',
    category: 'trending',
    label: 'OMG!',
    aspectRatio: 1.35,
    defaultWidth: 0.22,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 176 130">
      <path d="M24 14 H152 C161 14 168 21 168 30 V84 C168 93 161 100 152 100 H66 L36 120 L42 100 H24 C15 100 8 93 8 84 V30 C8 21 15 14 24 14 Z" fill="#FFFFFF" stroke="#18181B" stroke-width="5" stroke-linejoin="round"/>
      <text x="88" y="68" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="35" fill="#EF4444">OMG!</text>
    </svg>`,
  },

  // ==================== REACTIONS ====================
  {
    kind: 'mind-blown',
    category: 'reactions',
    label: 'Mind Blown',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <path d="M24 58 C10 48 14 28 32 28 C34 14 54 10 64 20 C74 10 94 14 96 28 C114 28 118 48 104 58 Z" fill="#F97316" stroke="#7C2D12" stroke-width="3.5"/>
      <path d="M36 52 C26 44 32 30 44 32 C48 20 64 18 70 28 C78 20 92 24 92 34 C102 36 102 48 92 52 Z" fill="#FDE047"/>
      <path d="M24 62 H104 C110 88 94 118 64 118 C34 118 18 88 24 62 Z" fill="#FACC15" stroke="#854D0E" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="46" cy="78" r="8" fill="#FFFFFF" stroke="#18181B" stroke-width="2.5"/>
      <circle cx="82" cy="78" r="8" fill="#FFFFFF" stroke="#18181B" stroke-width="2.5"/>
      <circle cx="46" cy="78" r="3.5" fill="#18181B"/>
      <circle cx="82" cy="78" r="3.5" fill="#18181B"/>
      <ellipse cx="64" cy="100" rx="11" ry="12" fill="#7F1D1D" stroke="#18181B" stroke-width="3"/>
    </svg>`,
  },
  {
    kind: 'love-eyes',
    category: 'reactions',
    label: 'Love Eyes',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <circle cx="64" cy="64" r="54" fill="#FACC15" stroke="#854D0E" stroke-width="4"/>
      <path d="M43 60 C43 60 25 49 25 38 C25 32 30 28 35 28 C39 28 42 30 43 33 C44 30 47 28 51 28 C56 28 61 32 61 38 C61 49 43 60 43 60 Z" fill="#E11D48" stroke="#881337" stroke-width="2"/>
      <path d="M85 60 C85 60 67 49 67 38 C67 32 72 28 77 28 C81 28 84 30 85 33 C86 30 89 28 93 28 C98 28 103 32 103 38 C103 49 85 60 85 60 Z" fill="#E11D48" stroke="#881337" stroke-width="2"/>
      <path d="M36 74 Q64 82 92 74 Q88 104 64 104 Q40 104 36 74 Z" fill="#7F1D1D" stroke="#18181B" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M42 76 Q64 82 86 76 L84 84 Q64 88 44 84 Z" fill="#FFFFFF"/>
    </svg>`,
  },
  {
    kind: 'laugh',
    category: 'reactions',
    label: 'Crying Laugh',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <g transform="rotate(-14 64 64)">
        <circle cx="64" cy="64" r="54" fill="#FACC15" stroke="#854D0E" stroke-width="4"/>
        <path d="M32 50 L48 44 L36 38" fill="none" stroke="#18181B" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M96 50 L80 44 L92 38" fill="none" stroke="#18181B" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M34 68 Q64 74 94 68 Q92 104 64 104 Q36 104 34 68 Z" fill="#7F1D1D" stroke="#18181B" stroke-width="4" stroke-linejoin="round"/>
        <path d="M39 70 Q64 75 89 70 L87 79 Q64 83 41 79 Z" fill="#FFFFFF"/>
        <path d="M18 56 C10 64 8 76 16 82 C24 88 31 78 24 66 Z" fill="#38BDF8" stroke="#0369A1" stroke-width="2.5"/>
        <path d="M110 56 C118 64 120 76 112 82 C104 88 97 78 104 66 Z" fill="#38BDF8" stroke="#0369A1" stroke-width="2.5"/>
      </g>
    </svg>`,
  },
  {
    kind: 'shocked',
    category: 'reactions',
    label: 'Shocked',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <defs>
        <linearGradient id="shockGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#38BDF8"/>
          <stop offset="48%" stop-color="#FACC15"/>
          <stop offset="100%" stop-color="#EAB308"/>
        </linearGradient>
      </defs>
      <circle cx="64" cy="64" r="54" fill="url(#shockGrad)" stroke="#1E293B" stroke-width="4"/>
      <ellipse cx="44" cy="52" rx="10" ry="13" fill="#FFFFFF" stroke="#18181B" stroke-width="2.5"/>
      <ellipse cx="84" cy="52" rx="10" ry="13" fill="#FFFFFF" stroke="#18181B" stroke-width="2.5"/>
      <circle cx="44" cy="53" r="4.5" fill="#18181B"/>
      <circle cx="84" cy="53" r="4.5" fill="#18181B"/>
      <ellipse cx="64" cy="92" rx="15" ry="20" fill="#7F1D1D" stroke="#18181B" stroke-width="3.5"/>
    </svg>`,
  },
  {
    kind: 'clapping',
    category: 'reactions',
    label: 'Clapping',
    aspectRatio: 1.15,
    defaultWidth: 0.22,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 138 120">
      <line x1="22" y1="22" x2="36" y2="34" stroke="#38BDF8" stroke-width="5" stroke-linecap="round"/>
      <line x1="69" y1="10" x2="69" y2="26" stroke="#FACC15" stroke-width="5" stroke-linecap="round"/>
      <line x1="116" y1="22" x2="102" y2="34" stroke="#38BDF8" stroke-width="5" stroke-linecap="round"/>
      <path d="M36 98 L24 62 C21 53 31 48 37 56 L50 74 L48 38 C48 29 59 28 61 37 L67 66 L76 42 C80 33 90 36 87 46 L81 68 L98 48 C104 42 112 48 106 56 L88 86 C80 100 50 110 36 98 Z" fill="#FDE047" stroke="#854D0E" stroke-width="4" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    kind: 'salute',
    category: 'reactions',
    label: 'Salute',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <circle cx="64" cy="64" r="54" fill="#FACC15" stroke="#854D0E" stroke-width="4"/>
      <path d="M34 52 Q44 42 54 52" fill="none" stroke="#18181B" stroke-width="5" stroke-linecap="round"/>
      <circle cx="82" cy="52" r="6" fill="#18181B"/>
      <path d="M46 82 Q64 90 82 80" fill="none" stroke="#18181B" stroke-width="5" stroke-linecap="round"/>
      <path d="M22 44 L54 28 C60 25 65 34 58 38 L34 52 C26 56 18 48 22 44 Z" fill="#FDE047" stroke="#854D0E" stroke-width="3.5" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    kind: 'thinking',
    category: 'reactions',
    label: 'Thinking',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <circle cx="64" cy="60" r="52" fill="#FACC15" stroke="#854D0E" stroke-width="4"/>
      <path d="M34 38 Q44 30 54 37" fill="none" stroke="#18181B" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M74 42 H92" fill="none" stroke="#18181B" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="44" cy="52" r="6" fill="#18181B"/>
      <circle cx="84" cy="54" r="6" fill="#18181B"/>
      <path d="M50 78 Q66 74 78 80" fill="none" stroke="#18181B" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M36 96 L52 84 C58 80 63 87 58 93 L50 100 L68 100 C74 100 75 110 68 111 L40 112 C33 112 31 102 36 96 Z" fill="#FDE047" stroke="#854D0E" stroke-width="3.5" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    kind: 'sparkles',
    category: 'reactions',
    label: 'Sparkles',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <path d="M54 12 L64 44 L96 54 L64 64 L54 96 L44 64 L12 54 L44 44 Z" fill="#FDE047" stroke="#CA8A04" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M98 16 L103 31 L118 36 L103 41 L98 56 L93 41 L78 36 L93 31 Z" fill="#FEF08A" stroke="#CA8A04" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M90 76 L94 90 L108 94 L94 98 L90 112 L86 98 L72 94 L86 90 Z" fill="#38BDF8" stroke="#0369A1" stroke-width="2.5" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    kind: 'crown',
    category: 'reactions',
    label: 'Crown',
    aspectRatio: 1.45,
    defaultWidth: 0.22,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110">
      <defs>
        <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FDE047"/>
          <stop offset="100%" stop-color="#D97706"/>
        </linearGradient>
      </defs>
      <path d="M16 86 L10 30 L48 56 L80 18 L112 56 L150 30 L144 86 Z" fill="url(#cg)" stroke="#78350F" stroke-width="4" stroke-linejoin="round"/>
      <rect x="14" y="84" width="132" height="16" rx="6" fill="#B45309" stroke="#78350F" stroke-width="3"/>
      <circle cx="80" cy="16" r="7" fill="#38BDF8" stroke="#0C4A6E" stroke-width="2.5"/>
      <circle cx="10" cy="28" r="6" fill="#F43F5E" stroke="#881337" stroke-width="2.5"/>
      <circle cx="150" cy="28" r="6" fill="#F43F5E" stroke="#881337" stroke-width="2.5"/>
      <circle cx="80" cy="64" r="7" fill="#EF4444"/>
      <circle cx="48" cy="68" r="5" fill="#38BDF8"/>
      <circle cx="112" cy="68" r="5" fill="#38BDF8"/>
    </svg>`,
  },
  {
    kind: 'fire',
    category: 'reactions',
    label: 'Fire',
    aspectRatio: 0.85,
    defaultWidth: 0.17,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140">
      <path d="M62 8 C74 34 106 46 106 84 C106 112 85 132 60 132 C34 132 14 112 14 84 C14 58 30 42 36 30 C38 44 46 48 50 46 C44 26 52 14 62 8 Z" fill="#F97316" stroke="#7C2D12" stroke-width="4" stroke-linejoin="round"/>
      <path d="M60 44 C70 60 88 70 88 94 C88 112 75 124 60 124 C45 124 32 112 32 94 C32 76 44 64 50 56 C52 66 58 68 60 44 Z" fill="#FACC15"/>
      <path d="M60 76 C66 84 72 90 72 102 C72 112 67 118 60 118 C53 118 48 112 48 102 C48 92 54 84 60 76 Z" fill="#FEF9C3"/>
    </svg>`,
  },
  {
    kind: 'heart',
    category: 'reactions',
    label: 'Heart',
    aspectRatio: 1.1,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 120">
      <defs>
        <linearGradient id="hg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FB7185"/>
          <stop offset="100%" stop-color="#E11D48"/>
        </linearGradient>
      </defs>
      <path d="M66 110 C66 110 10 76 10 38 C10 20 24 8 40 8 C52 8 61 15 66 24 C71 15 80 8 92 8 C108 8 122 20 122 38 C122 76 66 110 66 110 Z" fill="url(#hg)" stroke="#881337" stroke-width="4" stroke-linejoin="round"/>
      <path d="M28 32 C28 24 35 19 42 21" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="6" stroke-linecap="round"/>
    </svg>`,
  },
  {
    kind: 'thumbs-up',
    category: 'reactions',
    label: 'Thumbs Up',
    aspectRatio: 1.0,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
      <rect x="14" y="54" width="24" height="58" rx="6" fill="#2563EB" stroke="#1E3A8A" stroke-width="4"/>
      <path d="M40 58 L56 18 C61 10 74 14 72 28 L68 48 L104 48 C114 48 118 60 112 68 C116 74 114 84 108 88 C111 95 107 104 99 106 C100 113 94 118 84 118 L46 118 C41 118 38 114 38 109 L38 58 Z" fill="#FDE047" stroke="#854D0E" stroke-width="4" stroke-linejoin="round"/>
      <line x1="88" y1="68" x2="108" y2="68" stroke="#CA8A04" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="88" y1="86" x2="106" y2="86" stroke="#CA8A04" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="86" y1="103" x2="99" y2="103" stroke="#CA8A04" stroke-width="3.5" stroke-linecap="round"/>
    </svg>`,
  },

  // ==================== BADGES & ARROWS ====================
  {
    kind: 'neon-red-arrow',
    category: 'badges-arrows',
    label: 'Neon Arrow',
    aspectRatio: 1.95,
    defaultWidth: 0.26,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 195 100">
      <path d="M14 38 H114 V16 L181 50 L114 84 V62 H14 Z" fill="#EF4444" stroke="#FFFFFF" stroke-width="4" stroke-linejoin="round"/>
      <path d="M26 45 H122 V30 L162 50 L122 70 V55 H26 Z" fill="#FCA5A5" opacity="0.45"/>
    </svg>`,
  },
  {
    kind: 'hand-pointer',
    category: 'badges-arrows',
    label: 'Tap Pointer',
    aspectRatio: 1.05,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 126 120">
      <circle cx="56" cy="24" r="18" fill="none" stroke="#38BDF8" stroke-width="4" stroke-dasharray="6 4"/>
      <path d="M48 64 V24 C48 16 64 16 64 24 V52 C70 48 80 51 80 59 C86 55 96 58 96 66 C102 64 108 69 108 77 V90 C108 104 94 114 74 114 H56 C44 114 36 104 34 92 L26 74 C23 66 33 60 40 68 L48 76 Z" fill="#FFFFFF" stroke="#0F172A" stroke-width="4" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    kind: 'swipe-up',
    category: 'badges-arrows',
    label: 'Swipe Up',
    aspectRatio: 1.4,
    defaultWidth: 0.24,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 168 120">
      <rect x="8" y="8" width="152" height="104" rx="22" fill="rgba(15,23,42,0.88)" stroke="#38BDF8" stroke-width="3.5"/>
      <path d="M58 38 L84 20 L110 38" fill="none" stroke="#38BDF8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M58 58 L84 40 L110 58" fill="none" stroke="#E0F2FE" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="84" y="94" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="23" letter-spacing="1" fill="#FFFFFF">SWIPE UP</text>
    </svg>`,
  },
  {
    kind: 'look-here',
    category: 'badges-arrows',
    label: 'Look Here',
    aspectRatio: 2.65,
    defaultWidth: 0.3,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 265 100">
      <rect x="6" y="14" width="253" height="72" rx="36" fill="#FACC15" stroke="#18181B" stroke-width="4"/>
      <ellipse cx="39" cy="50" rx="13" ry="16" fill="#FFFFFF" stroke="#18181B" stroke-width="3"/>
      <ellipse cx="67" cy="50" rx="13" ry="16" fill="#FFFFFF" stroke="#18181B" stroke-width="3"/>
      <circle cx="43" cy="50" r="6" fill="#18181B"/>
      <circle cx="71" cy="50" r="6" fill="#18181B"/>
      <text x="166" y="60" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-weight="900" font-size="26" letter-spacing="0.8" fill="#18181B">LOOK HERE</text>
    </svg>`,
  },
  {
    kind: 'glow-circle',
    category: 'badges-arrows',
    label: 'Glow Circle',
    aspectRatio: 1.0,
    defaultWidth: 0.24,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140">
      <circle cx="70" cy="70" r="54" fill="none" stroke="#EF4444" stroke-width="10" opacity="0.45"/>
      <circle cx="70" cy="70" r="54" fill="none" stroke="#F43F5E" stroke-width="6"/>
      <circle cx="70" cy="70" r="54" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="18 12"/>
    </svg>`,
  },
  {
    kind: 'highlight-box',
    category: 'badges-arrows',
    label: 'Highlight Box',
    aspectRatio: 1.55,
    defaultWidth: 0.28,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 186 120">
      <rect x="10" y="10" width="166" height="100" rx="14" fill="rgba(250,204,21,0.08)" stroke="rgba(250,204,21,0.5)" stroke-width="3"/>
      <path d="M10 38 V18 C10 13 13 10 18 10 H42" fill="none" stroke="#FACC15" stroke-width="8" stroke-linecap="round"/>
      <path d="M144 10 H168 C173 10 176 13 176 18 V38" fill="none" stroke="#FACC15" stroke-width="8" stroke-linecap="round"/>
      <path d="M10 82 V102 C10 107 13 110 18 110 H42" fill="none" stroke="#FACC15" stroke-width="8" stroke-linecap="round"/>
      <path d="M144 110 H168 C173 110 176 107 176 102 V82" fill="none" stroke="#FACC15" stroke-width="8" stroke-linecap="round"/>
    </svg>`,
  },
  {
    kind: 'sunglasses',
    category: 'badges-arrows',
    label: 'Sunglasses',
    aspectRatio: 2.2,
    defaultWidth: 0.26,
    animated: false,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 100">
      <rect x="8" y="22" width="88" height="54" rx="16" fill="#09090B" stroke="#E4E4E7" stroke-width="5"/>
      <rect x="124" y="22" width="88" height="54" rx="16" fill="#09090B" stroke="#E4E4E7" stroke-width="5"/>
      <path d="M96 38 Q110 26 124 38" fill="none" stroke="#E4E4E7" stroke-width="7" stroke-linecap="round"/>
      <path d="M22 35 L46 35 L30 62 L18 62 Z" fill="rgba(255,255,255,0.22)"/>
      <path d="M138 35 L162 35 L146 62 L134 62 Z" fill="rgba(255,255,255,0.22)"/>
      <rect x="2" y="28" width="10" height="12" rx="3" fill="#FACC15"/>
      <rect x="208" y="28" width="10" height="12" rx="3" fill="#FACC15"/>
    </svg>`,
  },
  {
    kind: 'party-hat',
    category: 'badges-arrows',
    label: 'Party Hat',
    aspectRatio: 0.85,
    defaultWidth: 0.18,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140">
      <circle cx="60" cy="18" r="12" fill="#FACC15" stroke="#854D0E" stroke-width="3.5"/>
      <path d="M60 22 L104 122 Q60 134 16 122 Z" fill="#EC4899" stroke="#831843" stroke-width="4" stroke-linejoin="round"/>
      <path d="M45 56 L86 80 L94 98 L36 76 Z" fill="#38BDF8"/>
      <path d="M29 92 L99 112 L104 122 Q60 132 20 120 Z" fill="#A855F7"/>
      <circle cx="62" cy="52" r="5" fill="#FACC15"/>
      <circle cx="48" cy="100" r="5" fill="#4ADE80"/>
      <circle cx="76" cy="108" r="5" fill="#FACC15"/>
    </svg>`,
  },
  {
    kind: 'star',
    category: 'badges-arrows',
    label: 'Gold Star',
    aspectRatio: 1.05,
    defaultWidth: 0.2,
    animated: true,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 126">
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FEF08A"/>
          <stop offset="100%" stop-color="#F59E0B"/>
        </linearGradient>
      </defs>
      <polygon points="66,8 83,44 123,49 93,77 101,117 66,97 31,117 39,77 9,49 49,44" fill="url(#sg)" stroke="#92400E" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="66,24 76,47 101,50 83,68 88,93 66,81 44,93 49,68 31,50 56,47" fill="rgba(255,255,255,0.22)"/>
    </svg>`,
  },
];

export const STICKER_CATALOG: StickerDefinition[] = RAW_STICKERS.map((s) => {
  const {svg} = normalizeStickerSvg(s.svg);
  return {
    ...s,
    svg,
    dataUrl: encodeSvgDataUrl(svg),
  };
});

const stickerImageCache = new Map<StickerKind, HTMLImageElement>();
const stickerCanvasCache = new Map<StickerKind, HTMLCanvasElement>();
const stickerListeners = new Map<StickerKind, Set<() => void>>();

function notifyStickerLoaded(kind: StickerKind) {
  const set = stickerListeners.get(kind);
  if (!set) return;
  set.forEach((cb) => cb());
  set.clear();
}

function registerStickerListener(kind: StickerKind, cb?: () => void) {
  if (!cb) return;
  let set = stickerListeners.get(kind);
  if (!set) {
    set = new Set();
    stickerListeners.set(kind, set);
  }
  set.add(cb);
}

function drawFallbackStickerBadge(
  canvas: HTMLCanvasElement,
  def: StickerDefinition
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const pad = Math.max(6, Math.round(Math.min(w, h) * 0.08));
  const bw = w - pad * 2;
  const bh = h - pad * 2;
  const radius = Math.min(bw, bh) * 0.35;

  ctx.save();
  ctx.fillStyle = '#18181B';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(3, Math.round(Math.min(w, h) * 0.04));
  ctx.beginPath();
  ctx.moveTo(pad + radius, pad);
  ctx.arcTo(pad + bw, pad, pad + bw, pad + bh, radius);
  ctx.arcTo(pad + bw, pad + bh, pad, pad + bh, radius);
  ctx.arcTo(pad, pad + bh, pad, pad, radius);
  ctx.arcTo(pad, pad, pad + bw, pad, radius);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const fontSize = Math.max(18, Math.round(bh * 0.42));
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(def.label, w / 2, h / 2, bw - pad * 1.5);
  ctx.restore();
}

function rasterizeStickerToCanvas(
  kind: StickerKind,
  img: HTMLImageElement
): HTMLCanvasElement {
  const def = getStickerDefinition(kind);
  const {viewWidth, viewHeight} = normalizeStickerSvg(def.svg);
  const scale = Math.max(
    3,
    Math.ceil(120 / Math.max(1, Math.min(viewWidth, viewHeight)))
  );
  const targetW = Math.max(48, Math.round(viewWidth * scale));
  const targetH = Math.max(48, Math.round(viewHeight * scale));

  let canvas = stickerCanvasCache.get(kind);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    stickerCanvasCache.set(kind, canvas);
  } else if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, targetW, targetH);
    if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      ctx.drawImage(img, 0, 0, targetW, targetH);
    } else {
      drawFallbackStickerBadge(canvas, def);
    }
  }
  return canvas;
}

export function getStickersByCategory(
  category: StickerCategory
): StickerDefinition[] {
  return STICKER_CATALOG.filter((s) => s.category === category);
}

export function getStickerDefinition(kind: StickerKind): StickerDefinition {
  return (
    STICKER_CATALOG.find((s) => s.kind === kind) ?? STICKER_CATALOG[0]
  );
}

export function getStickerImageElement(
  kind: StickerKind,
  onLoaded?: () => void
): HTMLCanvasElement {
  const cachedCanvas = stickerCanvasCache.get(kind);
  const existingImg = stickerImageCache.get(kind);

  if (existingImg && existingImg.complete && existingImg.naturalWidth > 0) {
    if (cachedCanvas && cachedCanvas.dataset.svgReady === '1') {
      return cachedCanvas;
    }
    const readyCanvas = rasterizeStickerToCanvas(kind, existingImg);
    readyCanvas.dataset.svgReady = '1';
    return readyCanvas;
  }

  registerStickerListener(kind, onLoaded);

  if (!existingImg) {
    const def = getStickerDefinition(kind);
    const img = new Image();
    const fallbackCanvas = rasterizeStickerToCanvas(kind, img);
    img.onload = () => {
      const readyCanvas = rasterizeStickerToCanvas(kind, img);
      readyCanvas.dataset.svgReady = '1';
      notifyStickerLoaded(kind);
    };
    img.onerror = () => {
      notifyStickerLoaded(kind);
    };
    img.src = def.dataUrl;
    stickerImageCache.set(kind, img);
    return fallbackCanvas;
  }

  return cachedCanvas ?? rasterizeStickerToCanvas(kind, existingImg);
}

export function preloadStickerImage(
  kind: StickerKind
): Promise<HTMLCanvasElement> {
  const existingCanvas = stickerCanvasCache.get(kind);
  const existingImg = stickerImageCache.get(kind);
  if (
    existingImg &&
    existingImg.complete &&
    existingImg.naturalWidth > 0 &&
    existingCanvas?.dataset.svgReady === '1'
  ) {
    return Promise.resolve(existingCanvas);
  }
  return new Promise((resolve) => {
    const def = getStickerDefinition(kind);
    const img = existingImg ?? new Image();
    const finish = () => {
      const canvas = rasterizeStickerToCanvas(kind, img);
      canvas.dataset.svgReady =
        img.complete && img.naturalWidth > 0 ? '1' : '0';
      notifyStickerLoaded(kind);
      resolve(canvas);
    };
    if (img.complete && img.naturalWidth > 0) {
      finish();
      return;
    }
    img.addEventListener('load', finish, {once: true});
    img.addEventListener('error', finish, {once: true});
    if (!img.src) img.src = def.dataUrl;
    stickerImageCache.set(kind, img);
  });
}
