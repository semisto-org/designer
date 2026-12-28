import { usePage } from '@inertiajs/react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, MapLibreEvent } from 'maplibre-gl'
import { Eye } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/Button'
import { toast } from '@/components/ui/toast'
import { geometryCenter } from '@/collab/geometry'
import { t } from '@/lib/i18n'
import { useEditor } from '@/map/editor/EditorContext'
import type { SharedProps } from '@/types'
import {
  colorFor, follow, getPresence, joinPresence, onPeerMove, onTerrain, peopleOf, sendMove, setHere, usePresence, wants, type MapView,
} from './presence'
import { lookAtPoint, onLookPoint, useLooking } from './look'

const SOURCE = 'presence-selection'
const LINE = 'presence-selection-line'
const POINT = 'presence-selection-point'
const CURSOR_STALE_MS = 30_000

/**
 * On the map, for people working together: the element each person
 * selected, ringed in their colour with their name; « Suivre sa vue »
 * (this map moves with theirs until one moves it by hand); the cursors
 * one asked to see. This tab sends its own view or cursor only to whoever
 * asked for it.
 */
export default function PresenceOverlay() {
  const editor = useEditor()
  const { instance, features, selectedId } = editor
  const mapId = editor.map.id
  const userId = usePage<SharedProps>().props.currentUser?.id
  const { peers, following, cursors, watchers } = usePresence()

  useEffect(() => (userId == null ? undefined : joinPresence(mapId, 'map', userId)), [mapId, userId])
  useEffect(() => { setHere({ selectedId }) }, [selectedId])

  // What the others selected, ringed in their colour.
  const others = peopleOf(peers, 'map').filter((p) => onTerrain(p.page))
  const selections = others.flatMap((peer) => {
    const feature = peer.selectedId == null ? null : features.find((f) => f.properties.id === peer.selectedId)
    return feature ? [{ peer, feature }] : []
  })
  const selectionKey = selections.map(({ peer, feature }) => `${peer.client}:${feature.properties.id}:${feature.properties.lockVersion}`).join('|')
  useEffect(() => {
    const data = {
      type: 'FeatureCollection' as const,
      features: selections.map(({ peer, feature }) => ({
        type: 'Feature' as const, geometry: feature.geometry, properties: { color: colorFor(peer.user.id) },
      })),
    }
    const existing = instance.getSource(SOURCE) as GeoJSONSource | undefined
    if (existing) {
      existing.setData(data)
    } else {
      instance.addSource(SOURCE, { type: 'geojson', data })
      instance.addLayer({
        id: LINE, type: 'line', source: SOURCE, filter: ['!=', ['geometry-type'], 'Point'],
        paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.9, 'line-dasharray': [2, 1] },
      })
      instance.addLayer({
        id: POINT, type: 'circle', source: SOURCE, filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 14, 'circle-color': 'transparent', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3 },
      })
    }
  }, [instance, selectionKey])
  useEffect(() => () => {
    if (!instance.getStyle()) return
    ;[LINE, POINT].forEach((id) => instance.getLayer(id) && instance.removeLayer(id))
    if (instance.getSource(SOURCE)) instance.removeSource(SOURCE)
  }, [instance])

  // Their names next to what they selected.
  const labels = useRef(new Map<string, maplibregl.Marker>())
  useEffect(() => {
    const wanted = new Set<string>()
    for (const { peer, feature } of selections) {
      const at = geometryCenter(feature.geometry)
      if (!at) continue
      wanted.add(peer.client)
      let marker = labels.current.get(peer.client)
      if (!marker) {
        const element = document.createElement('div')
        element.className = 'pointer-events-none rounded-full px-2 py-0.5 text-sm font-semibold text-white shadow ring-2 ring-white'
        marker = new maplibregl.Marker({ element, anchor: 'bottom', offset: [0, -12] }).setLngLat(at).addTo(instance)
        labels.current.set(peer.client, marker)
      }
      const element = marker.getElement()
      element.style.backgroundColor = colorFor(peer.user.id)
      element.textContent = peer.user.name.split(' ')[0]
      marker.setLngLat(at)
    }
    for (const [client, marker] of labels.current) {
      if (!wanted.has(client)) {
        marker.remove()
        labels.current.delete(client)
      }
    }
  }, [instance, selectionKey])
  useEffect(() => () => {
    labels.current.forEach((m) => m.remove())
    labels.current.clear()
  }, [])

  // « Regarde ici » : armed, the next click on the map is the spot shown to the others…
  const looking = useLooking()
  useEffect(() => {
    if (!looking) return
    const onClick = (event: maplibregl.MapMouseEvent) => lookAtPoint([event.lngLat.lng, event.lngLat.lat])
    instance.once('click', onClick)
    return () => {
      instance.off('click', onClick)
    }
  }, [instance, looking])
  // …and the spots they show here pulse for a moment, with their name.
  useEffect(() => onLookPoint((look) => {
    if (!look.point) return
    const name = look.user.name.split(' ')[0]
    const element = document.createElement('div')
    element.className = 'presence-look-point'
    element.style.setProperty('--look-color', colorFor(look.user.id))
    const label = document.createElement('span')
    label.textContent = name
    element.appendChild(label)
    const marker = new maplibregl.Marker({ element }).setLngLat(look.point).addTo(instance)
    window.setTimeout(() => marker.remove(), 8_000)
    const point = look.point
    const inView = instance.getBounds().contains(point)
    toast(t('live.look.here', { name }), inView ? {} : {
      action: { label: t('live.look.go'), run: () => instance.flyTo({ center: point, zoom: Math.max(instance.getZoom(), 17) }) },
    })
  }), [instance])

  // « Suivre sa vue »: their moves move this map, until one moves it by hand.
  useEffect(() => onPeerMove((peer) => {
    if (peer.client !== getPresence().following || !peer.view) return
    const { center, zoom, bearing, pitch } = peer.view
    instance.easeTo({ center, zoom, bearing, pitch, duration: 300 })
  }), [instance])
  useEffect(() => {
    if (!following) return
    const byHand = (event: MapLibreEvent & { originalEvent?: Event }) => {
      if (event.originalEvent) follow(null)
    }
    instance.on('movestart', byHand)
    return () => {
      instance.off('movestart', byHand)
    }
  }, [instance, following])

  // This tab's view and cursor, only for whoever asked.
  const wantsView = Object.values(watchers).some((w) => w.view)
  const wantsCursor = Object.values(watchers).some((w) => w.cursor)
  useEffect(() => {
    if (!wantsView) return
    const view = (): MapView => {
      const c = instance.getCenter()
      return { center: [c.lng, c.lat], zoom: instance.getZoom(), bearing: instance.getBearing(), pitch: instance.getPitch() }
    }
    sendMove({ view: view() })
    let last = 0
    let timer: number | undefined
    const onMove = () => {
      const now = performance.now()
      window.clearTimeout(timer)
      if (now - last > 150) {
        last = now
        sendMove({ view: view() })
      } else {
        timer = window.setTimeout(() => { last = performance.now(); sendMove({ view: view() }) }, 150)
      }
    }
    instance.on('move', onMove)
    return () => {
      window.clearTimeout(timer)
      instance.off('move', onMove)
    }
  }, [instance, wantsView])
  useEffect(() => {
    if (!wantsCursor) return
    let last = 0
    const onMouse = (event: maplibregl.MapMouseEvent) => {
      const now = performance.now()
      if (now - last < 80 || !wants('cursor')) return
      last = now
      sendMove({ cursor: [event.lngLat.lng, event.lngLat.lat] })
    }
    instance.on('mousemove', onMouse)
    return () => {
      instance.off('mousemove', onMouse)
    }
  }, [instance, wantsCursor])

  // The cursors one asked to see.
  const pointers = useRef(new Map<string, maplibregl.Marker>())
  useEffect(() => {
    const now = Date.now()
    const shown = new Set<string>()
    for (const peer of peers) {
      if (!cursors.includes(peer.client) || !peer.cursor || now - peer.cursorAt > CURSOR_STALE_MS) continue
      shown.add(peer.client)
      let marker = pointers.current.get(peer.client)
      if (!marker) {
        const element = document.createElement('div')
        element.className = 'pointer-events-none flex items-start gap-1'
        element.innerHTML = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M1 1l5 14 2-6 6-2z" stroke="white" stroke-width="1.5" stroke-linejoin="round"/></svg><span class="mt-3 rounded-full px-1.5 text-sm font-semibold text-white shadow"></span>'
        marker = new maplibregl.Marker({ element, anchor: 'top-left' }).setLngLat(peer.cursor).addTo(instance)
        pointers.current.set(peer.client, marker)
      }
      const element = marker.getElement()
      const color = colorFor(peer.user.id)
      element.querySelector('path')?.setAttribute('fill', color)
      const label = element.querySelector('span')
      if (label) {
        label.textContent = peer.user.name.split(' ')[0]
        label.style.backgroundColor = color
      }
      marker.setLngLat(peer.cursor)
    }
    for (const [client, marker] of pointers.current) {
      if (!shown.has(client)) {
        marker.remove()
        pointers.current.delete(client)
      }
    }
  }, [instance, peers, cursors])
  useEffect(() => () => {
    pointers.current.forEach((m) => m.remove())
    pointers.current.clear()
  }, [])

  const followed = following ? peers.find((p) => p.client === following) : null
  if (!followed) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white py-1 pl-3 pr-1 text-sm text-loam-800 shadow-lg ring-2" style={{ ['--tw-ring-color' as string]: colorFor(followed.user.id) }}>
        <Eye className="h-4 w-4 text-loam-500" aria-hidden />
        <span>{t('live.presence.following', { name: followed.user.name })}</span>
        <Button size="sm" variant="ghost" onClick={() => follow(null)}>{t('live.presence.stop')}</Button>
      </div>
    </div>
  )
}
