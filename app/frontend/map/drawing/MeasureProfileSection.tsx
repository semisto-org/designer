import type { MapFeature } from '@/types'
import MeasureProfile from './MeasureProfile'

/** A saved distance keeps its elevation profile, and follows its shape when it is edited. */
export default function MeasureProfileSection({ feature }: { feature: MapFeature }) {
  return feature.geometry.type === 'LineString' ? <MeasureProfile line={feature.geometry.coordinates} done /> : null
}
