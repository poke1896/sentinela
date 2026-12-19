const SVG_NS = 'http://www.w3.org/2000/svg'

export const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id)
  if (!node) throw new Error(`missing #${id}`)
  return node as T
}

type Attrs = Record<string, string | number | boolean | undefined>
type Child = Node | string | null | undefined | false

function apply(node: Element, attrs: Attrs, children: Child[]): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    node.setAttribute(k, v === true ? '' : String(v))
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) node.append(child)
}

/** Tiny DOM builder. Text always goes through text nodes, never innerHTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  apply(node, attrs, children)
  return node
}

export function svg(tag: string, attrs: Attrs = {}, ...children: Child[]): SVGElement {
  const node = document.createElementNS(SVG_NS, tag)
  apply(node, attrs, children)
  return node
}

/** Widths and the like go through the CSSOM: the page CSP forbids inline style attributes. */
export function setVar(node: HTMLElement, name: string, value: string): void {
  node.style.setProperty(name, value)
}

const ICONS = new Map<string, string>(
  Object.entries({
    overview: 'M4 4h7v8H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 14h7v6H4z',
    transactions: 'M4 6h16M4 12h16M4 18h10',
    queue: 'M4 5h16v10h-5l-1.5 2.5h-3L9 15H4zM4 15v4h16v-4',
    rules: 'M5 4v16M12 4v16M19 4v16M3 9h4M10 15h4M17 8h4',
    performance: 'M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6',
    api: 'M8 7 3 12l5 5M16 7l5 5-5 5M14 4l-4 16',
    credit: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5M6.5 12h.01M17.5 12h.01',
    security: 'M12 3 5 5.5v6c0 4.500 3 8 7 9.500 4-1.500 7-5 7-9.500v-6zM9 12l2 2 4-4',
    identity: 'M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M5 21a7 7 0 0 1 14 0M17 14l2 2 3-3',
    password_spray: 'M5 6h14M5 12h14M5 18h14M9 3v6M15 9v6M9 15v6',
    brute_force: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2',
    mfa_fatigue: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM9 8h6M9 12h6M11 18h2',
    impossible_travel_login: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM9 9.500l3 3 3-3',
    kerberoasting_signal: 'M3 8h18v8H3zM7 12h.01M11 12h6M3 8l3-4h12l3 4',
    ntlm_downgrade: 'M12 4v14M6 12l6 6 6-6M5 21h14',
    new_country_privileged: 'M5 21V4M5 4h11l-2 4 2 4H5M19 14l1 2 2 .5-1.500 1.500.5 2.500-2-1-2 1 .5-2.500L16 16.500l2-.5z',
    service_account_interactive: 'M4 5h16v11H4zM8 20h8M12 16v4M9 9l-2 2 2 2M15 9l2 2-2 2',
    structuring: 'M4 18h16M6 14h12M8 10h8M10 6h4',
    pos: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM2 10h20M6 15h4',
    atm: 'M3 6h18v12H3zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M6.5 9.5v.01M17.5 14.5v.01',
    ecommerce: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3',
    velocity: 'M13 2 4 14h7l-1 8 9-12h-7z',
    amount_anomaly: 'M3 17l6-6 4 4 8-8M15 7h6v6',
    impossible_travel: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5',
    card_testing: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M21 21l-5-5',
    new_country: 'M5 21V4M5 4h11l-2 4 2 4H5',
    night_cash: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
    risky_merchant: 'M12 3 2 20h20zM12 10v4M12 17v.01',
    account_takeover: 'M12 3 5 5.5v6c0 4.500 3 8 7 9.500 4-1.500 7-5 7-9.500v-6zM12 8a2 2 0 1 0 0 4 2 2 0 1 0 0-4M8.500 16a3.500 3.500 0 0 1 7 0',
    sim_swap: 'M7 2h7l4 4v16H7zM10 12h5v6h-5zM12.500 12v6M10 15h5',
    new_device: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
    pause: 'M8 5v14M16 5v14',
    play: 'M7 4.5v15l12-7.5z',
    menu: 'M4 7h16M4 12h16M4 17h16',
    close: 'M6 6l12 12M18 6 6 18',
    copy: 'M9 9h10v11H9zM5 15V4h10',
    check: 'm5 12.5 4.5 4.5L19 7.5',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
    github: 'M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22',
    user: 'M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M4 21a8 8 0 0 1 16 0',
    shield: 'M12 3 5 5.5v6c0 4.500 3 8 7 9.500 4-1.500 7-5 7-9.500v-6z',
  }),
)

export function icon(name: string, cls = 'ico'): SVGElement {
  return svg('svg', { viewBox: '0 0 24 24', class: cls, 'aria-hidden': 'true', focusable: 'false' }, svg('path', { d: ICONS.get(name) ?? ICONS.get('pos') ?? '' }))
}
