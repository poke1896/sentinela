import { api } from './api.js'
import { credit } from './credit.js'
import { identity } from './identity.js'
import { onCaseChange, type View } from './bus.js'
import { $, el, icon } from './dom.js'
import { refreshDrawer } from './drawer.js'
import { decimal, getLang, num, setLang, t, tDyn } from './i18n.js'
import { overview } from './overview.js'
import { perfView } from './performance.js'
import { queue } from './queue.js'
import { rules } from './rules.js'
import { security } from './security.js'
import { S, openCases, sample } from './state.js'
import { loadReference, setRate, startStream, togglePause } from './stream.js'
import { transactions } from './transactions.js'
import type { Lang, Route } from './types.js'

const ROUTES: readonly Route[] = ['overview', 'transactions', 'queue', 'rules', 'performance', 'api', 'credit', 'security', 'identity']
const views = new Map<Route, View>([
  ['overview', overview],
  ['transactions', transactions],
  ['queue', queue],
  ['rules', rules],
  ['performance', perfView],
  ['api', api],
  ['credit', credit],
  ['security', security],
  ['identity', identity],
])
let route: Route = 'overview'

// ------------------------------------------------------------------ theme

const THEME_KEY = 'sentinela-theme'
type Theme = 'light' | 'dark'

function currentTheme(): Theme {
  const set = document.documentElement.dataset['theme']
  if (set === 'light' || set === 'dark') return set
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function renderThemeButton(): void {
  const dark = currentTheme() === 'dark'
  const btn = $('theme-btn')
  btn.replaceChildren(icon(dark ? 'sun' : 'moon'))
  const label = dark ? t('themeToLight') : t('themeToDark')
  btn.setAttribute('aria-label', label)
  btn.title = label
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1220' : '#f6f7f9')
}

try {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'light' || saved === 'dark') document.documentElement.dataset['theme'] = saved
} catch {
  /* storage blocked */
}
$('theme-btn').addEventListener('click', () => {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark'
  document.documentElement.dataset['theme'] = next
  try {
    localStorage.setItem(THEME_KEY, next)
  } catch {
    /* storage blocked */
  }
  renderThemeButton()
})
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderThemeButton)

// ------------------------------------------------------------------ static text and chrome

function applyStatic(): void {
  document.documentElement.lang = getLang()
  document.title = t('docTitle')
  for (const n of document.querySelectorAll<HTMLElement>('[data-i18n]')) n.textContent = tDyn(n.dataset['i18n'] ?? '')
  for (const n of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) n.setAttribute('aria-label', tDyn(n.dataset['i18nAria'] ?? ''))
  for (const n of document.querySelectorAll<HTMLElement>('[data-icon]')) n.replaceChildren(icon(n.dataset['icon'] ?? ''))
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) b.setAttribute('aria-pressed', String(b.dataset['lang'] === getLang()))
  $('menu-btn').replaceChildren(icon('menu'))
}

function renderChrome(): void {
  $('title').textContent = t(`nav_${route}`)
  $('subtitle').textContent = t(`sub_${route}`)
  const status = $('status')
  status.className = `pill status status-${S.status}`
  const label = status.querySelector('.label')
  if (label) label.textContent = t(S.status)
  const fx = $('fx')
  if (S.fx === null) {
    fx.textContent = t('fxLoading')
    fx.removeAttribute('title')
  } else if (S.fx === 'offline') {
    fx.textContent = t('fxOffline')
  } else {
    fx.textContent = `US$ 1 = ₡${decimal(S.fx.rate, 2)}`
    const hint = S.fx.source === 'hacienda' ? t('fxHacienda') : t('fxFallback')
    fx.title = hint
    fx.setAttribute('aria-label', `${fx.textContent}. ${hint}`)
  }
  const pause = $('pause')
  pause.replaceChildren(icon(S.paused ? 'play' : 'pause'), el('span', {}, S.paused ? t('resume') : t('pause')))
  pause.setAttribute('aria-pressed', String(S.paused))
  renderThemeButton()
  renderCounts()
}

function renderCounts(): void {
  const open = openCases().length
  const q = $('count-queue')
  q.hidden = open === 0
  q.textContent = num(open)
  const x = $('count-tx')
  x.hidden = S.txs.length === 0
  x.textContent = num(S.txs.length)
}

// ------------------------------------------------------------------ rendering loop

let timer = 0
let last = 0
function schedule(): void {
  if (timer) return
  timer = window.setTimeout(
    () => {
      timer = 0
      requestAnimationFrame((ts) => {
        last = ts
        flush()
      })
    },
    Math.max(0, 180 - (performance.now() - last)),
  )
}

function flush(): void {
  views.get(route)?.update()
  renderCounts()
}

function renderAll(): void {
  for (const v of views.values()) v.build()
  renderChrome()
  refreshDrawer()
  views.get(route)?.update(true)
}

// ------------------------------------------------------------------ routing

const isRoute = (s: string): s is Route => (ROUTES as readonly string[]).includes(s)

function routeFromHash(): Route {
  const name = /^#\/([a-z]+)/.exec(location.hash)?.[1] ?? ''
  return isRoute(name) ? name : 'overview'
}

function show(next: Route, moveFocus: boolean): void {
  route = next
  for (const id of views.keys()) $(`view-${id}`).hidden = id !== route
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-route]')) {
    if (a.dataset['route'] === route) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  renderChrome()
  views.get(route)?.update(true)
  closeMenu()
  window.scrollTo(0, 0)
  if (moveFocus) $('title').focus({ preventScroll: true })
}

window.addEventListener('hashchange', () => show(routeFromHash(), true))

// ------------------------------------------------------------------ mobile menu

function setMenu(open: boolean): void {
  $('sidebar').classList.toggle('open', open)
  $('nav-scrim').hidden = !open
  $('menu-btn').setAttribute('aria-expanded', String(open))
  $('menu-btn').setAttribute('aria-label', open ? t('closeMenu') : t('openMenu'))
}
function closeMenu(): void {
  setMenu(false)
}
$('menu-btn').addEventListener('click', () => setMenu(!$('sidebar').classList.contains('open')))
$('nav-scrim').addEventListener('click', closeMenu)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('sidebar').classList.contains('open')) closeMenu()
})

// ------------------------------------------------------------------ controls

const speedButtons = [...document.querySelectorAll<HTMLButtonElement>('#speed [data-rate]')]
function chooseSpeed(btn: HTMLButtonElement): void {
  for (const b of speedButtons) {
    b.setAttribute('aria-checked', String(b === btn))
    b.tabIndex = b === btn ? 0 : -1
  }
  setRate(Number(btn.dataset['rate']))
}
for (const btn of speedButtons) {
  btn.tabIndex = btn.getAttribute('aria-checked') === 'true' ? 0 : -1
  btn.addEventListener('click', () => chooseSpeed(btn))
  btn.addEventListener('keydown', (e) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (dir === 0) return
    e.preventDefault()
    const next = speedButtons[(speedButtons.indexOf(btn) + dir + speedButtons.length) % speedButtons.length]
    if (next) {
      chooseSpeed(next)
      next.focus()
    }
  })
}

$('pause').addEventListener('click', () => {
  togglePause()
  renderChrome()
  views.get(route)?.update(true)
})

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-lang]')) {
  btn.addEventListener('click', () => {
    const next: Lang = btn.dataset['lang'] === 'en' ? 'en' : 'es'
    if (next === getLang()) return
    setLang(next)
    applyStatic()
    renderAll()
    setMenu($('sidebar').classList.contains('open'))
  })
}

onCaseChange(() => {
  views.get(route)?.update(true)
  refreshDrawer()
  renderCounts()
})

// ------------------------------------------------------------------ boot

for (const [id, v] of views) $(`view-${id}`).append(v.root)
applyStatic()
for (const v of views.values()) v.build()
show(routeFromHash(), false)
setInterval(() => {
  sample()
}, 1000)
loadReference(() => {
  renderChrome()
  views.get(route)?.update(true)
})
startStream({
  onTx: schedule,
  onStatus: () => {
    renderChrome()
    schedule()
  },
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) schedule()
})
