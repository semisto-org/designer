import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { t } from '@/lib/i18n'
import { useMapInstance } from '@/map/MapContext'
import type { DeliverablePhoto, DeliverableSoilSample } from '@/types/collab'

const SOURCE = 'deliverable-points'
const LAYER = 'deliverable-points'
const LABELS = 'deliverable-points-labels'
// The brand plum for photos, the mango of « attention » for soil points: the
// same colours as the editor's photo and soil overlays (tokens prune-600, humus-500).
const PHOTO_COLOR = 'rgb(91 87 129)'
const SOIL_COLOR = 'rgb(239 159 39)'

export type PointPick = { kind: 'photo' | 'soil'; id: number }

/**
 * The deliverable's photos and soil points on the plan: a dot where each
 * photo was taken and each sample was dug, to walk to on site. A tap opens
 * the photo or scrolls to the analysis; hovering a photo's dot shows it. The
 * photo one came from with « Voir sur le plan » stays pinned at its dot, so
 * that the plan says what was seen there (a client's review, 2026-12-14).
 * Installed idempotently.
 */
export function PointsLayer({ photos, samples, onPick, pinnedPhotoId = null, onUnpin }: {
  photos: DeliverablePhoto[]
  samples: DeliverableSoilSample[]
  onPick: (pick: PointPick) => void
  pinnedPhotoId?: number | null
  onUnpin?: () => void
}) {
  const map = useMapInstance()
  const photosRef = useRef(photos)
  photosRef.current = photos
  const pickRef = useRef(onPick)
  pickRef.current = onPick

  // The photo pinned at its dot after « Voir sur le plan ».
  useEffect(() => {
    const photo = pinnedPhotoId != null ? photos.find((p) => p.id === pinnedPhotoId) : null
    if (!map || !photo || photo.lng == null || photo.lat == null) return
    const popup = new maplibregl.Popup({ closeButton: true, closeOnClick: false, offset: 14, maxWidth: '240px', className: 'photo-preview' })
      .setLngLat([photo.lng, photo.lat])
      .setDOMContent(photoCard(photo, () => pickRef.current({ kind: 'photo', id: photo.id })))
      .addTo(map)
    popup.on('close', () => onUnpin?.())
    return () => { popup.remove() }
  }, [map, photos, pinnedPhotoId, onUnpin])

  useEffect(() => {
    if (!map) return
    const data: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        ...photos.filter((p) => p.lng != null && p.lat != null).map((p) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: [p.lng as number, p.lat as number] },
          properties: { kind: 'photo', id: p.id, label: '' },
        })),
        ...samples.filter((s) => s.lng != null && s.lat != null).map((s) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: [s.lng as number, s.lat as number] },
          properties: { kind: 'soil', id: s.id, label: s.label },
        })),
      ],
    }
    const source = map.getSource(SOURCE) as GeoJSONSource | undefined
    if (source) source.setData(data)
    else map.addSource(SOURCE, { type: 'geojson', data })
    if (!map.getLayer(LAYER)) {
      map.addLayer({
        id: LAYER,
        type: 'circle',
        source: SOURCE,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 4, 19, 8],
          'circle-color': ['match', ['get', 'kind'], 'soil', SOIL_COLOR, PHOTO_COLOR],
          'circle-stroke-color': 'white',
          'circle-stroke-width': 2,
        },
      })
    }
    if (!map.getLayer(LABELS)) {
      map.addLayer({
        id: LABELS,
        type: 'symbol',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'soil'],
        layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-offset': [0, 1.2], 'text-anchor': 'top' },
        paint: { 'text-color': 'rgb(64 52 40)', 'text-halo-color': 'white', 'text-halo-width': 1.5 },
      })
    }
  }, [map, photos, samples])

  useEffect(() => {
    if (!map) return
    const click = (event: MapLayerMouseEvent) => {
      const feature = event.features?.[0]
      if (!feature) return
      const { kind, id } = feature.properties as { kind: 'photo' | 'soil'; id: number }
      onPick({ kind, id: Number(id) })
    }
    const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '200px', className: 'photo-preview' })
    const enter = (event: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer'
      const feature = event.features?.[0]
      if (feature?.properties?.kind !== 'photo') return
      const photo = photosRef.current.find((p) => p.id === Number(feature.properties?.id))
      if (photo && photo.lng != null && photo.lat != null) hover.setLngLat([photo.lng, photo.lat]).setDOMContent(photoCard(photo)).addTo(map)
    }
    const leave = () => { map.getCanvas().style.cursor = ''; hover.remove() }
    map.on('click', LAYER, click)
    map.on('mouseenter', LAYER, enter)
    map.on('mouseleave', LAYER, leave)
    return () => {
      map.off('click', LAYER, click)
      map.off('mouseenter', LAYER, enter)
      map.off('mouseleave', LAYER, leave)
      hover.remove()
    }
  }, [map, onPick])

  return null
}

/** A photo's thumbnail and caption, for the plan's bubbles; a button to open it when `open` is given. */
function photoCard(photo: DeliverablePhoto, open?: () => void) {
  const box = document.createElement('div')
  box.className = 'space-y-1.5'
  const img = document.createElement('img')
  img.src = photo.thumbUrl
  img.alt = photo.caption ?? ''
  img.className = 'block aspect-[4/3] w-full rounded-lg object-cover'
  box.append(img)
  if (photo.caption) {
    const caption = document.createElement('p')
    caption.textContent = photo.caption
    caption.className = 'text-sm text-loam-800'
    box.append(caption)
  }
  if (open) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = t('deliverables.page.open_photo')
    button.className = 'rounded-full bg-prune-600 px-3 py-1 text-sm font-semibold text-white hover:bg-prune-700'
    button.addEventListener('click', open)
    box.append(button)
  }
  return box
}

/** Centres the plan on a point, for « Voir sur le plan ». */
export function flyTo(map: import('maplibre-gl').Map | null, lng: number | null, lat: number | null) {
  if (!map || lng == null || lat == null) return
  map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 19) })
}
