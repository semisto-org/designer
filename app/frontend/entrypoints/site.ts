// The public website's only script (layouts/site). Every page reads and
// works without it; it adds the address search, the before/after line and
// the moving clouds of the first picture.
import { track } from '@/lib/analytics'

type Place = { lng: number; lat: number; label: string; detail?: string | null }

const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)]

function door(form: HTMLFormElement) {
  const input = form.querySelector<HTMLInputElement>('input')!
  const out = form.querySelector<HTMLElement>('.door-out')!
  const say = (key: string) => { out.textContent = form.dataset[key] ?? '' }
  const headers = () => ({
    Accept: 'application/json', 'Content-Type': 'application/json',
    'X-CSRF-Token': document.querySelector<HTMLMetaElement>('meta[name=csrf-token]')?.content ?? '',
  })

  const start = async (place: Place) => {
    say('starting')
    const response = await fetch('/essai', {
      method: 'POST', headers: headers(), body: JSON.stringify({ lng: place.lng, lat: place.lat, address: place.label, via: 'home' }),
    })
    const body = await response.json().catch(() => ({})) as { path?: string; message?: string }
    if (!body.path) { out.textContent = body.message ?? form.dataset.error ?? ''; return }
    track('try_address')
    location.assign(body.path)
  }

  // On a phone, someone may be standing on the land.
  const locate = form.querySelector<HTMLButtonElement>('[data-locate]')
  if (locate && 'geolocation' in navigator && matchMedia('(pointer: coarse)').matches) {
    locate.hidden = false
    locate.addEventListener('click', () => {
      out.textContent = locate.dataset.locating!
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => void start({ lng: coords.longitude, lat: coords.latitude, label: locate.dataset.located! }).catch(() => say('error')),
        () => { out.textContent = locate.dataset.denied! },
        { enableHighAccuracy: true, timeout: 12000 },
      )
    })
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const q = input.value.trim()
    if (q.length < 3) return input.focus()
    say('searching')
    void (async () => {
      try {
        const response = await fetch(`/essai/geocode?q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } })
        const { results = [], message } = await response.json() as { results?: Place[]; message?: string }
        if (message || !response.ok) out.textContent = message ?? form.dataset.error ?? ''
        else if (results.length === 0) say('none')
        else if (results.length === 1) await start(results[0])
        else {
          say('choose')
          const list = document.createElement('ul')
          for (const place of results.slice(0, 6)) {
            const button = Object.assign(document.createElement('button'), { type: 'button', textContent: place.label })
            if (place.detail) button.append(Object.assign(document.createElement('small'), { textContent: place.detail }))
            button.addEventListener('click', () => void start(place).catch(() => say('error')))
            const item = document.createElement('li')
            item.append(button)
            list.append(item)
          }
          out.append(list)
          list.querySelector('button')?.focus()
        }
      } catch {
        say('error')
      }
    })()
  })
}

all<HTMLFormElement>('[data-door]').forEach(door)

all<HTMLElement>('[data-compare]').forEach((figure) => {
  const range = figure.querySelector('input')!
  range.addEventListener('input', () => figure.style.setProperty('--at', `${range.value}%`))
})

// Thirty years of a garden, a frame per year; until someone moves the slider
// the page only carries the still of year 15.
all<HTMLElement>('[data-scrub]').forEach((figure) => {
  const range = figure.querySelector('input')!
  const year = figure.querySelector('output b')!
  let video: HTMLVideoElement | null = null
  const seek = () => { if (video && video.readyState > 0) video.currentTime = ((Number(range.value) - 0.5) / Number(range.max)) * video.duration }
  const load = () => {
    if (video) return
    video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: figure.dataset.scrub! })
    video.setAttribute('aria-hidden', 'true')
    video.style.opacity = '0'
    video.addEventListener('loadedmetadata', seek)
    video.addEventListener('seeked', () => { video!.style.opacity = '1' })
    figure.querySelector('.scrub-view')!.append(video)
  }
  for (const event of ['pointerdown', 'focus', 'pointerenter']) range.addEventListener(event, load)
  range.addEventListener('input', () => { load(); year.textContent = range.value; seek() })
})

// The clouds pass over the terrain on a computer only, once the page is
// ready, and never for someone who asked for less motion or less data.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
if (!calm && matchMedia('(min-width: 60rem)').matches) {
  addEventListener('load', () => setTimeout(() => all<HTMLElement>('[data-loop]').forEach((block) => {
    const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true })
    video.setAttribute('aria-hidden', 'true')
    for (const src of block.dataset.loop!.split(' ')) video.append(Object.assign(document.createElement('source'), { src, type: `video/${src.split('.').pop()}` }))
    video.addEventListener('playing', () => video.classList.add('on'), { once: true })
    block.append(video)
    new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void video.play().catch(() => {}); else video.pause() }).observe(block)
  }), 800))
}

const top = document.querySelector('.top')
addEventListener('scroll', () => top?.classList.toggle('stuck', scrollY > 8), { passive: true })
// The menu closes when one looks elsewhere.
document.addEventListener('click', (event) => all<HTMLDetailsElement>('.menu[open]').forEach((menu) => { if (!menu.contains(event.target as Node)) menu.open = false }))

// « Pour votre dossier » alone on paper, or in a PDF.
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-print]')) {
  button.hidden = false
  button.addEventListener('click', () => {
    document.documentElement.classList.add('print-file')
    print()
    document.documentElement.classList.remove('print-file')
  })
}
