'use client'

/**
 * The small shared pieces of a notebook: icons, each study tool's colour,
 * and the soft tinted backgrounds that work in light and dark alike
 * (mixed into the surface rather than fixed colours).
 */

const svg = (size, children, extra = {}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0" {...extra}>
    {children}
  </svg>
)

export const Plus = ({ size = 16 }) => svg(size, <path d="M12 5v14M5 12h14" />)
export const Back = ({ size = 16 }) => svg(size, <path d="M15 5l-7 7 7 7" />)
export const Upload = ({ size = 22 }) => svg(size, <><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></>)
export const Send = ({ size = 16 }) => svg(size, <path d="M12 19V5M6 11l6-6 6 6" />, { strokeWidth: 2 })
export const Dots = ({ size = 16 }) => svg(size, <><circle cx="12" cy="5.5" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="18.5" r="1" fill="currentColor" /></>)
export const Pencil = ({ size = 13 }) => svg(size, <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />)
export const Pin = ({ size = 14 }) => svg(size, <path d="M6 4h12v16l-6-4-6 4z" />)
export const PanelLeft = ({ size = 17 }) => svg(size, <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15" /></>)
export const PanelRight = ({ size = 17 }) => svg(size, <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M14.5 4.5v15" /></>)

export const SourceIcon = ({ kind, size = 16 }) => {
  const p = {
    pdf: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>,
    image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m20.5 16-5-5-8 8.5" /></>,
    link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
    video: <><rect x="2.5" y="5" width="19" height="14" rx="3.5" /><path d="m10 9.2 5 2.8-5 2.8z" fill="currentColor" /></>,
  }[kind] || <path d="M5 6h14M5 10h14M5 14h10M5 18h7" />
  return svg(size, p)
}

/** Each tool's icon and hue. The hue tints its tile and its rows. */
export const TOOLS = {
  guide: { hue: '#7c5cc4', icon: <><path d="M5 4h10l4 4v12H5z" /><path d="M9 11h6M9 15h6M9 7h3" /></> },
  quiz: { hue: '#3f8f68', icon: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.4M12 16.8h.01" /></> },
  cards: { hue: '#c27a1a', icon: <><rect x="3.5" y="7" width="13" height="12" rx="2" /><path d="M7.5 7V5.5a1.5 1.5 0 0 1 1.5-1.5h10a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-2.5" /></> },
  lesson: { hue: '#2f6fc4', icon: <><path d="M3 8l9-4 9 4-9 4z" /><path d="M7 10v5c0 1.5 2.2 3 5 3s5-1.5 5-3v-5" /></> },
  map: { hue: '#c2456b', icon: <><circle cx="12" cy="12" r="2.5" /><circle cx="5" cy="6" r="1.8" /><circle cx="19" cy="6" r="1.8" /><circle cx="5" cy="18" r="1.8" /><circle cx="19" cy="18" r="1.8" /><path d="M10.2 10.4 6.4 7.2M13.8 10.4l3.8-3.2M10.2 13.6l-3.8 3.2M13.8 13.6l3.8 3.2" /></> },
  note: { hue: '#6b6b6b', icon: <><path d="M5 4h14v16H5z" /><path d="M9 9h6M9 13h6M9 17h3" /></> },
}

export const ToolIcon = ({ kind, size = 18 }) => svg(size, TOOLS[kind]?.icon || TOOLS.note.icon)

/** A soft tint of a hue over the panel surface. */
export const tint = (hue, pct = 13) => `color-mix(in srgb, ${hue} ${pct}%, var(--surface))`

/** Notebook cards on the list: a hue picked steadily from the id. */
const CARD_HUES = ['#3f8f68', '#2f6fc4', '#7c5cc4', '#c27a1a', '#c2456b', '#0f8a8a', '#7a8a2e']
export const cardHue = (id) => CARD_HUES[[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % CARD_HUES.length]

export const ago = (iso) => {
  const mins = (Date.now() - new Date(iso).getTime()) / 60000
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${Math.floor(mins)}m ago`
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`
  if (mins < 2880) return 'Yesterday'
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: mins > 525600 ? 'numeric' : undefined })
}
