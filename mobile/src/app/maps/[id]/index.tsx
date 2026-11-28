// The terrain: one full-screen map of the place around the person's blue
// dot, and one notebook sheet over it. At rest the sheet says what this
// month asks and what grows around; « Noter ici » opens what one can note;
// a feature tapped on the map or in the list fills it with that feature.
// The map itself works offline from the downloaded copy.
import { Camera, Map, Marker, UserLocation, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native'
import * as Location from 'expo-location'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { display, useDisplay } from '@/lib/display'
import { hidesMore, isShown } from '@/lib/display-core'
import { memoryOf } from '@/lib/memory'
import { observationYear, signsToLookFor } from '@/lib/season'
import { firstHourMissions } from '@/lib/firstHour'
import { anchor, boundsOf, gpsProperties } from '@/lib/geo'
import { formatDate, formatDistance, t, todayIso } from '@/lib/i18n'
import { outbox } from '@/lib/outbox'
import { pickFeatureId } from '@/lib/pick'
import { photosHere } from '@/lib/retake'
import { around, whereFrom } from '@/lib/terrain'
import { canEdit, type MapFeature, type Position, type Survival } from '@/lib/types'
import { haptics } from '@/lib/haptics'
import { arrived, lastCheck, nextTarget, remaining, takeDue, toPlant, type Round } from '@/lib/tour'
import { useVisit, visits } from '@/lib/visit'
import { visitNotes } from '@/lib/visit-core'
import { FeatureLayers } from '@/map/FeatureLayers'
import { ChatPins } from '@/map/ChatPins'
import { chat, useChat } from '@/lib/chat'
import { presence } from '@/lib/presence'
import { colorFor } from '@/lib/presence-core'
import { PresenceFaces } from '@/map/PresenceFaces'
import { pinnedHere } from '@/lib/chat-core'
import { useMapBundle } from '@/state/useMapBundle'
import { useWeek } from '@/state/useWeek'
import { useMapStyle } from '@/state/useMapStyle'
import { useOnline, useOutbox, useSendProgress } from '@/state/sync'
import {
  AROUND_RADIUS, FeatureBody, FeatureTop, NoteTop, RestBody, RestTop, TourTop, VisitBody, VisitTop, whereLabel, type NoteChoice, type QuickAction,
} from '@/terrain/SheetContent'
import { VisitRecord } from '@/terrain/VisitRecord'
import { chooseMedia } from '@/ui/chooseMedia'
import { Icon } from '@/ui/Icon'
import { Body, Button, IconButton, Notice } from '@/ui/kit'
import { cameraPadding, useLayout } from '@/ui/layout'
import { Sheet, type SheetLevel } from '@/ui/Sheet'
import { toast } from '@/ui/Toast'
import { colors, fonts, radius, shadows, space, touch, type } from '@/ui/theme'

export default function Terrain() {
  const mapId = Number(useLocalSearchParams<{ id: string }>().id)
  const { bundle, error } = useMapBundle(mapId)
  const online = useOnline()
  const pending = useOutbox().ops.filter((op) => op.mapId === mapId)
  const progress = useSendProgress()
  const insets = useSafeAreaInsets()
  const camera = useRef<CameraRef>(null)
  const mapRef = useRef<MapRef>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [me, setMe] = useState<Position | null>(null)
  const [located, setLocated] = useState<'yes' | 'pending' | 'denied'>('pending')
  const [follow, setFollow] = useState(false)
  const [noting, setNoting] = useState(false)
  // On a tablet the notebook is a column beside the map, open at rest; on a phone it rests folded.
  const layout = useLayout()
  const rest: SheetLevel = layout.wide ? 1 : 0
  const [level, setLevel] = useState<SheetLevel>(rest)
  const shown = useDisplay(mapId)
  const mapStyle = useMapStyle(mapId, bundle)
  const visit = useVisit(mapId)
  const [accuracy, setAccuracy] = useState<number | null>(null)
  // A round on the land: the planting round, or the spring take check.
  const [round, setRound] = useState<Round | null>(null)
  const touring = round !== null
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set())
  const [heading, setHeading] = useState<number | null>(null)

  // The blue dot's position, for distances and for placing things.
  // Every 2 m is enough for « à 12 m au nord-est », and spares the battery.
  useEffect(() => {
    let sub: Location.LocationSubscription | null = null
    let gone = false
    Location.requestForegroundPermissionsAsync().then(async ({ granted }) => {
      if (gone) return
      if (!granted) { setLocated('denied'); return }
      const watcher = await Location.watchPositionAsync({ accuracy: Location.LocationAccuracy.High, distanceInterval: 2 }, (fix) => {
        setMe([fix.coords.longitude, fix.coords.latitude])
        setAccuracy(fix.coords.accuracy ?? null)
        setLocated('yes')
      })
      // The screen closed while permission was asked: stop at once.
      if (gone) watcher.remove()
      else sub = watcher
    })
    return () => { gone = true; sub?.remove() }
  }, [])

  // On the planting round, the arrow follows the way the phone faces.
  useEffect(() => {
    if (!touring) return
    let sub: Location.LocationSubscription | null = null
    let gone = false
    Location.watchHeadingAsync((h) => setHeading(h.trueHeading >= 0 ? h.trueHeading : h.magHeading >= 0 ? h.magHeading : null))
      .then((watcher) => { if (gone) watcher.remove(); else sub = watcher })
      .catch(() => setHeading(null))
    return () => { gone = true; sub?.remove() }
  }, [touring])

  // What the display shows: the map, the list around and the selection follow it.
  const visible = useMemo(
    () => (bundle ? bundle.features.filter((f) => isShown(f.properties, shown, bundle.planting)) : []),
    [bundle, shown],
  )
  const selected = useMemo(() => visible.find((f) => f.id === selectedId) ?? null, [visible, selectedId])
  const nearby = useMemo(() => (me ? around(visible, me, { radius: AROUND_RADIUS }) : []), [visible, me])
  const shotHere = useMemo(() => (me && bundle ? photosHere(bundle.photos, me) : []), [bundle, me])
  const week = useWeek(mapId)
  const memory = useMemo(() => (bundle ? memoryOf({ photos: bundle.photos, features: bundle.features }) : null), [bundle])
  const firstHour = useMemo(() => (bundle ? firstHourMissions(bundle.firstHour, bundle.features) : null), [bundle])
  const seasons = useMemo(() => (bundle ? { seasons: observationYear(bundle.features), lookFor: signsToLookFor(bundle.features) } : null), [bundle])
  const toCheck = useMemo(() => (bundle ? takeDue(bundle.takeRound, bundle.features, pending) : new Set<number>()), [bundle, pending])
  const target = useMemo(() => {
    if (!round || !bundle || !me) return null
    return nextTarget(bundle.features, me, skipped, round === 'take' ? (f) => toCheck.has(f.id) : toPlant)
  }, [round, bundle, me, skipped, toCheck])
  const toPlantCount = useMemo(() => (bundle ? remaining(bundle.features) : 0), [bundle])
  const here = target ? arrived(target.meters, accuracy) : false
  const targetId = target?.feature.id ?? null
  // A soft buzz when one reaches the plant, and the map turns to the next one.
  useEffect(() => { if (here) haptics.success() }, [here, targetId])
  useEffect(() => {
    if (!target || !bundle) return
    display.reveal(mapId, target.feature.properties, bundle.planting)
    camera.current?.easeTo({ center: anchor(target.feature.geometry), duration: 500, padding: cameraPadding(layout, 320) })
  }, [targetId]) // eslint-disable-line react-hooks/exhaustive-deps
  const visitNoted = useMemo(() => (bundle && visit ? visitNotes(bundle, visit.key) : []), [bundle, visit])

  // The map's discussion, for those who take part in it: live while this
  // screen is open, so the discussion opens and closes over it instantly.
  const member = bundle?.map.chat === true
  const discussion = useChat()
  const [spot, setSpot] = useState<number | null>(null)
  useEffect(() => (member ? chat.attach(mapId) : undefined), [member, mapId])
  // Who else is on this map (website or phone), and what they point us to.
  useEffect(() => presence.attach(mapId), [mapId])
  useEffect(() => { presence.select(selectedId) }, [selectedId])
  const [lookAt, setLookAt] = useState<{ point: Position; name: string; color: string } | null>(null)
  useEffect(() => presence.onLook((look) => {
    if (look.page !== 'map' || !look.point) return
    const point = look.point
    const name = look.user.name.split(' ')[0]
    setLookAt({ point, name, color: colorFor(look.user.id) })
    haptics.success()
    toast(t('mobile.live.look', { name }), { tone: 'info', action: { label: t('mobile.live.go'), onPress: () => {
      setFollow(false)
      camera.current?.easeTo({ center: point, zoom: 19, duration: 600, padding: cameraPadding(layout, 240) })
    } } })
  }), [layout])
  useEffect(() => {
    if (!lookAt) return
    const timer = setTimeout(() => setLookAt(null), 12_000)
    return () => clearTimeout(timer)
  }, [lookAt])
  const chatMessages = member && discussion.mapId === mapId ? discussion.messages : []
  const saidHere = useMemo(() => (me ? pinnedHere(chatMessages, me) : []), [chatMessages, me])
  // A pin or a cited element tapped in the discussion: shown here, on the map.
  useEffect(() => chat.onFocus((focus) => {
    setFollow(false)
    if (focus.kind === 'spot') {
      setSpot(focus.messageId)
      setSelectedId(null)
      setLevel(rest)
      camera.current?.easeTo({ center: focus.position, zoom: 19, duration: 500, padding: cameraPadding(layout, 240) })
    } else {
      const feature = bundle?.features.find((f) => f.id === focus.id)
      if (!feature) { toast(t('mobile.chat.feature_gone'), { tone: 'info' }); return }
      if (bundle) display.reveal(mapId, feature.properties, bundle.planting)
      setSpot(null)
      setNoting(false)
      setSelectedId(feature.id)
      setLevel(1)
      camera.current?.easeTo({ center: anchor(feature.geometry), duration: 500, padding: cameraPadding(layout, 360) })
    }
  }), [bundle, mapId, layout.wide, layout.panel]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!bundle) {
    return (
      <View style={[s.fill, s.center, { padding: space.xl, gap: space.md }]}>
        <Body>{error === 'not_found' ? t('mobile.terrain.not_found') : !online ? t('mobile.terrain.offline_not_downloaded') : t('mobile.terrain.loading')}</Body>
        <Button variant="secondary" label={t('mobile.common.back')} onPress={() => router.back()} />
      </View>
    )
  }

  const editable = canEdit(bundle.map)
  const failed = pending.filter((op) => op.error).length
  const waiting = pending.length - failed
  // On arrival the place fills the screen: its outline, else everything drawn on it.
  const bbox = boundsOf(bundle.map.boundary) ?? bundle.map.bbox
  // Online first: a quiet « à jour » most of the time; the outbox speaks only when it holds something.
  const sync = failed > 0
    ? { icon: 'error' as const, color: colors.clay700, label: t('mobile.terrain.failed', { count: failed }) }
    : waiting > 0
      // « Envoi 2 sur 5… » only while a round really goes out; otherwise what waits, and why.
      ? { icon: online ? 'sending' as const : 'offline' as const, color: colors.humus700, label: progress
          ? t('mobile.outbox.progress', { done: String(Math.min(progress.done + 1, progress.total)), total: String(progress.total) })
          : t(online ? 'mobile.terrain.to_send' : 'mobile.terrain.waiting', { count: waiting }) }
      : { icon: online ? 'synced' as const : 'offline' as const, color: online ? colors.leaf700 : colors.loam600, label: online ? t('mobile.terrain.synced') : t('mobile.terrain.offline') }

  const go = (pathname: string, params: Record<string, string> = {}) =>
    router.push({ pathname: pathname as never, params: { id: String(mapId), ...params } })
  const openChat = (messageId?: number) => {
    if (messageId) chat.openAt(messageId)
    go('/maps/[id]/chat')
  }

  const pick = (feature: MapFeature) => {
    setNoting(false)
    setSelectedId(feature.id)
    setLevel(1)
    setFollow(false)
    camera.current?.easeTo({ center: anchor(feature.geometry), duration: 400, padding: cameraPadding(layout, 360) })
  }
  const unselect = () => { setSelectedId(null); setLevel(rest) }

  // A walk on the land: every note taken until « Terminer » joins its report.
  const startVisit = () => {
    visits.start(mapId)
    setNoting(false)
    setLevel(rest)
    toast(t('mobile.visit.start'), { body: t('mobile.visit.start_hint'), tone: 'info' })
  }

  const addPhoto = async (feature: MapFeature | null) => {
    const choice = await chooseMedia()
    if (!choice) return
    for (const item of choice.items) {
      outbox.add({
        type: 'uploadPhoto', mapId, file: item.file, takenAt: item.takenAt,
        lng: item.position?.[0] ?? null, lat: item.position?.[1] ?? null, featureId: feature?.id ?? null, heading: item.heading ?? null,
      })
    }
    const count = choice.items.length
    const title = count > 1 ? 'mobile.photo.saved_title_many' : choice.items[0].video ? 'mobile.photo.saved_title_video' : 'mobile.photo.saved_title'
    const body = feature ? t(count > 1 ? 'mobile.photo.saved_feature_many' : 'mobile.photo.saved_feature')
      : choice.from === 'library' ? t('mobile.photo.saved_library', { count }) : t('mobile.photo.saved')
    toast(t(title), { body })
  }

  const note = (choice: NoteChoice) => {
    setNoting(false)
    if (choice === 'photo') void addPhoto(null)
    else go(`/maps/[id]/${choice}`)
  }

  // A plant one has just put in the ground: one tap, and « Annuler » for a slip of the thumb.
  const markPlanted = (feature: MapFeature, { at, message }: { at?: Position; message?: string } = {}) => {
    const op = outbox.add({
      type: 'updateFeature', mapId, featureId: feature.id, lockVersion: feature.properties.lockVersion,
      changes: { patch: { planted_on: todayIso() }, ...(at ? { geometry: { type: 'Point', coordinates: at } } : {}) },
    })
    toast(message ?? t('mobile.terrain.planted_toast'), {
      action: {
        label: t('mobile.terrain.undo'),
        onPress: () => {
          if (outbox.get().ops.some((o) => o.id === op.id)) outbox.discard(op.id)
          else outbox.add({ type: 'updateFeature', mapId, featureId: feature.id, lockVersion: feature.properties.lockVersion, changes: { patch: { planted_on: null }, ...(at ? { geometry: feature.geometry } : {}) } })
          toast(t('mobile.terrain.undone'), { tone: 'info' })
        },
      },
    })
  }

  const startTour = (which: Round = 'plant') => {
    setSkipped(new Set())
    setSelectedId(null)
    setNoting(false)
    setRound(which)
    setLevel(rest)
  }
  const endTour = () => { setRound(null); setHeading(null) }

  // The plant is not quite where it was drawn: it goes where the person stands.
  const moveHere = (feature: MapFeature) => {
    if (!me) { toast(t('mobile.terrain.no_position'), { tone: 'info' }); return }
    const op = outbox.add({
      type: 'updateFeature', mapId, featureId: feature.id, lockVersion: feature.properties.lockVersion,
      changes: { patch: gpsProperties(accuracy), geometry: { type: 'Point', coordinates: me } },
    })
    haptics.success()
    toast(t('mobile.terrain.moved_toast', { accuracy: formatDistance(Math.max(1, accuracy ?? 3)) }), {
      action: {
        label: t('mobile.terrain.undo'),
        onPress: () => {
          if (outbox.get().ops.some((o) => o.id === op.id)) outbox.discard(op.id)
          else outbox.add({ type: 'updateFeature', mapId, featureId: feature.id, lockVersion: feature.properties.lockVersion, changes: { geometry: feature.geometry } })
          toast(t('mobile.terrain.undone'), { tone: 'info' })
        },
      },
    })
  }

  // The label read again on the land: another cultivar, or another species.
  const relabel = (feature: MapFeature) => go('/maps/[id]/plant', { featureId: String(feature.id) })

  // The take round: one look, one gesture, the next plant.
  const noteTake = (feature: MapFeature, survival: Survival) => {
    const op = outbox.add({ type: 'createObservation', mapId, featureId: feature.id, observedOn: todayIso(), kind: 'follow_up', survival, vigor: null, note: null, photo: null })
    const label = t(`mobile.take.${survival}`)
    if (survival === 'established') haptics.success()
    toast(t('mobile.take.saved', { survival: label.toLowerCase() }), {
      body: survival === 'established' ? undefined : t(`mobile.take.${survival}_hint`),
      action: {
        label: t('mobile.terrain.undo'),
        onPress: () => {
          // Still waiting to go out: it never reaches the journal. Once sent, it is an entry of the journal, deleted from the plant's sheet.
          if (outbox.get().ops.some((o) => o.id === op.id)) { outbox.discard(op.id); toast(t('mobile.terrain.undone'), { tone: 'info' }) }
          else go('/maps/[id]/features/[featureId]', { featureId: String(feature.id) })
        },
      },
    })
  }

  const roundGestures = (feature: MapFeature): QuickAction[] => round === 'take'
    ? [
        { key: 'established', icon: 'plant', label: t('mobile.take.established'), onPress: () => noteTake(feature, 'established'), primary: here },
        { key: 'struggling', icon: 'warning', label: t('mobile.take.struggling'), onPress: () => noteTake(feature, 'struggling') },
        { key: 'dead', icon: 'dead', label: t('mobile.take.dead'), onPress: () => noteTake(feature, 'dead') },
        { key: 'skip', icon: 'skip', label: t('mobile.tour.skip'), onPress: () => setSkipped((all) => new Set([...all, feature.id])), ghost: true },
      ]
    : [
        { key: 'planted', icon: 'planted', label: t('mobile.tour.planted'), onPress: () => markPlanted(feature, { message: t('mobile.tour.planted_toast') }), primary: here },
        { key: 'here', icon: 'point', label: t('mobile.tour.planted_here'), hint: t('mobile.tour.planted_here_hint'),
          onPress: () => { if (me) markPlanted(feature, { at: me, message: t('mobile.tour.moved_toast') }) } },
        { key: 'label', icon: 'label', label: t('mobile.tour.label'), hint: t('mobile.tour.label_hint'), onPress: () => relabel(feature) },
        { key: 'skip', icon: 'skip', label: t('mobile.tour.skip'), onPress: () => setSkipped((all) => new Set([...all, feature.id])), ghost: true },
      ]

  // On the take round, a word about the plant: when it went in, and what its last check said.
  const takeNote = (feature: MapFeature): string | null => {
    if (round !== 'take') return null
    const last = lastCheck(bundle.takeRound, feature.id)
    const planted = typeof feature.properties.planted_on === 'string'
      ? t('mobile.take.planted', { when: feature.properties.planted_on_precision === 'year' ? feature.properties.planted_on.slice(0, 4) : formatDate(feature.properties.planted_on) })
      : null
    const before = last?.lastObservedOn && last.lastSurvival
      ? t('mobile.take.last', { year: last.lastObservedOn.slice(0, 4), survival: t(`mobile.take.${last.lastSurvival}`).toLowerCase() })
      : null
    return [planted, before].filter(Boolean).join(' · ') || null
  }

  const quickActions = (feature: MapFeature): QuickAction[] => {
    const open = () => go('/maps/[id]/features/[featureId]', { featureId: String(feature.id) })
    if (!editable) return [{ key: 'open', icon: 'sheet', label: t('mobile.terrain.open_full'), onPress: open, primary: true }]
    const isPlant = feature.properties.kind === 'plant'
    const list: QuickAction[] = []
    if (isPlant && !feature.properties.planted_on) list.push({ key: 'planted', icon: 'planted', label: t('mobile.terrain.planted_today'), onPress: () => markPlanted(feature), primary: true })
    if (isPlant && feature.properties.planted_on) list.push({ key: 'follow', icon: 'followUp', label: t('mobile.terrain.follow_up'), onPress: open, primary: true })
    list.push({ key: 'photo', icon: 'photo', label: t('mobile.actions.photo'), onPress: () => void addPhoto(feature) })
    // Corrected on the spot: a point that is not where it stands on the land, a label read again.
    if (feature.geometry.type === 'Point' && me) list.push({ key: 'here', icon: 'here', label: t('mobile.terrain.move_here'), hint: t('mobile.terrain.move_here_hint'), onPress: () => moveHere(feature) })
    if (isPlant) list.push({ key: 'label', icon: 'label', label: t('mobile.terrain.label'), hint: t('mobile.tour.label_hint'), onPress: () => relabel(feature) })
    if (isPlant) list.push({ key: 'identify', icon: 'identify', label: t('mobile.actions.identify'), onPress: () => go('/maps/[id]/identify', { featureId: String(feature.id) }) })
    return list
  }

  const photosOf = (feature: MapFeature) =>
    bundle.photos.filter((p) => p.featureId === feature.id).sort((a, b) => (b.takenAt ?? '').localeCompare(a.takenAt ?? ''))
  const where = selected && me ? (() => { const w = whereFrom(me, selected); return whereLabel(w.meters, w.direction) })() : null

  return (
    <View style={s.fill}>
      <Map ref={mapRef} style={s.fill} mapStyle={mapStyle} compass compassPosition={{ top: insets.top + (member ? 128 : 72), right: 12 }}
        attribution={false} logo={false}
        onPress={(e) => { if (!('features' in e.nativeEvent && pickFeatureId(e.nativeEvent.features) !== null)) unselect() }}
        onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) setFollow(false) }}
        onRegionDidChange={(e) => presence.moved(e.nativeEvent.center, e.nativeEvent.zoom, e.nativeEvent.bearing, e.nativeEvent.pitch)}>
        <Camera
          ref={camera}
          initialViewState={bbox ? { bounds: bbox, padding: layout.wide ? cameraPadding(layout, 0, insets.top + 88) : { top: insets.top + 88, bottom: 200, left: 24, right: 24 } } : { center: bundle.map.center ?? [4.95, 50.32], zoom: bundle.map.zoom ?? 17 }}
          trackUserLocation={follow ? 'heading' : undefined}
          onTrackUserLocationChange={(e) => setFollow(!!e.nativeEvent.trackUserLocation)}
        />
        <FeatureLayers bundle={bundle} display={shown} selectedId={selectedId ?? (touring ? targetId : null)}
          onSelect={(id) => { const feature = id === null ? null : visible.find((f) => f.id === id); if (feature) pick(feature); else unselect() }} />
        {member && <ChatPins messages={chatMessages} focusedId={spot} onPress={openChat} />}
        <UserLocation accuracy heading />
        {lookAt && (
          <Marker lngLat={lookAt.point} anchor="bottom">
            <View style={[s.look, { borderColor: lookAt.color }]} accessibilityLabel={t('mobile.live.look', { name: lookAt.name })}>
              <Text style={s.lookName} maxFontSizeMultiplier={1.2}>{lookAt.name}</Text>
            </View>
          </Marker>
        )}
      </Map>

      {/* Header: back, the map's name on a paper label (readable in the sun) with its sync state */}
      <View style={[s.header, { paddingTop: insets.top + 8 }]}>
        <IconButton icon="back" label={t('mobile.common.back')} onPress={() => router.back()} />
        <Pressable
          // On a tablet the name sits over the notebook column, the map's buttons at the far right.
          style={[s.titleChip, layout.wide && { flex: 0, width: layout.panel - touch.field - space.sm }]}
          accessibilityRole="button"
          accessibilityHint={t('mobile.outbox.title')}
          onPress={() => go('/maps/[id]/outbox')}
        >
          <Text style={s.headerTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>{bundle.map.name}</Text>
          <View style={s.headerLine}>
            <Icon name={sync.icon} size={16} color={sync.color} />
            <Text style={[s.headerSub, { color: sync.color }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{sync.label}</Text>
          </View>
        </Pressable>
        {layout.wide && <View style={{ flex: 1 }} />}
        <IconButton icon="display" label={hidesMore(shown) ? t('mobile.terrain.hides_more') : t('mobile.display.open')} dot={hidesMore(shown)}
          onPress={() => go('/maps/[id]/display')} />
        <IconButton icon="follow" label={t('mobile.terrain.follow')} active={follow} onPress={() => setFollow((v) => !v)} />
      </View>

      {/* The map's discussion, under the header on the right: a paper label with what is new. */}
      {member && (
        <Pressable style={[s.chatButton, { top: insets.top + 72 }]} onPress={() => openChat()} hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={discussion.unread > 0 ? t('mobile.chat.open_unread', { count: discussion.unread }) : discussion.unread < 0 ? t('mobile.chat.open_some') : t('mobile.chat.open')}>
          <Icon name="chat" size={20} color={colors.prune700} />
          <Text style={s.chatLabel} maxFontSizeMultiplier={1.3}>{t('mobile.chat.button')}</Text>
          {discussion.unread !== 0 && (
            <View style={s.chatBadge}><Text style={s.chatBadgeText} maxFontSizeMultiplier={1.2}>{discussion.unread > 0 ? String(Math.min(discussion.unread, 99)) : '•'}</Text></View>
          )}
        </Pressable>
      )}

      {/* The others on this map right now, next to the sources button. */}
      <PresenceFaces top={insets.top + 72} left={layout.wide ? layout.panel + space.lg : space.md + 36 + space.sm} />

      {/* The map's sources (aerial photo, base map), on paper like the rest, under the back button. */}
      <Pressable style={[s.credits, layout.wide ? { left: undefined, right: space.md, bottom: Math.max(space.md, insets.bottom) } : { top: insets.top + 72 }]} onPress={() => mapRef.current?.showAttribution()} hitSlop={6}
        accessibilityRole="button" accessibilityLabel={t('mobile.terrain.credits')}>
        <Icon name="info" size={18} color={colors.loam600} />
      </Pressable>

      <Sheet
        level={level}
        onLevel={setLevel}
        bottomInset={insets.bottom}
        topInset={insets.top + touch.field + 24}
        docked={layout.wide ? { width: layout.panel } : undefined}
        top={
          <>
            {bundle.map.readOnlyByPlan && <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}><Notice tone="warning">{t('mobile.maps.read_only_by_plan')}</Notice></View>}
            {round && editable && !selected
              ? <TourTop round={round} target={target} left={round === 'take' ? toCheck.size : toPlantCount} skippedLeft={skipped.size} planting={bundle.planting}
                  accuracy={accuracy} heading={heading} located={located === 'yes'} onEnd={endTour}
                  note={target ? takeNote(target.feature) : null} gestures={target ? roundGestures(target.feature) : []} />
              : selected
              ? <FeatureTop mapId={mapId} feature={selected} planting={bundle.planting} photo={photosOf(selected)[0] ?? null} where={where}
                  gestures={quickActions(selected)} onClose={unselect} />
              : visit && editable
                ? <VisitTop visit={visit} count={visitNoted.length} onTheme={(theme) => go('/maps/[id]/visit-note', theme ? { theme } : {})}
                    onEnd={() => go('/maps/[id]/visit-end')} recorder={<VisitRecord mapId={mapId} visit={visit} />} />
                : noting
                  ? <NoteTop onChoose={note} onClose={() => setNoting(false)} />
                  : <RestTop editable={editable} onNote={() => { setNoting(true); setLevel(rest) }} onVisit={startVisit} />}
          </>
        }
      >
        {selected
          ? <FeatureBody mapId={mapId} feature={selected} photos={photosOf(selected)}
              onOpen={() => go('/maps/[id]/features/[featureId]', { featureId: String(selected.id) })}
              onPhoto={(photo) => go('/maps/[id]/photo/[photoId]', { photoId: String(photo.id) })} />
          : visit && editable
            ? <VisitBody notes={visitNoted} planting={bundle.planting} onPick={pick} />
            : <RestBody toPlant={editable && !touring ? toPlantCount : 0} onTour={() => startTour('plant')}
                toCheck={editable && !touring && bundle.takeRound?.open ? toCheck.size : 0} onTake={() => startTour('take')} around={nearby} located={located} planting={bundle.planting} onPick={pick} viewer={!editable && !bundle.map.readOnlyByPlan}
                mapId={mapId} photosHere={shotHere} memory={memory} week={week} saidHere={saidHere} onSaid={openChat}
                firstHour={editable && firstHour ? {
                  data: firstHour,
                  onMission: (key) => go(key === 'water' ? '/maps/[id]/storm' : key === 'season' ? '/maps/[id]/season' : '/maps/[id]/bioindicator'),
                } : null}
                year={editable && seasons ? { ...seasons, onSign: (sign) => go('/maps/[id]/season', { sign }) } : null} onPhoto={(photo) => go('/maps/[id]/photo/[photoId]', { photoId: String(photo.id) })} />}
      </Sheet>
    </View>
  )
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.loam50 },
  center: { alignItems: 'center', justifyContent: 'center' },
  credits: {
    position: 'absolute', left: space.md, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.loam200, ...shadows.xs,
  },
  header: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  titleChip: {
    flex: 1, minHeight: touch.field, justifyContent: 'center', paddingHorizontal: space.md, paddingVertical: 6,
    backgroundColor: colors.paper, borderRadius: radius.control, borderWidth: 1, borderColor: colors.loam200, ...shadows.md,
  },
  headerTitle: { ...type.mapName, fontSize: 19, lineHeight: 23, color: colors.loam900 },
  headerLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerSub: { ...type.meta, flexShrink: 1 },
  chatButton: {
    position: 'absolute', right: space.md, minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md,
    backgroundColor: colors.paper, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.loam200, ...shadows.md,
  },
  chatLabel: { fontFamily: fonts.bold, fontSize: 15, color: colors.prune700 },
  look: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 3, backgroundColor: colors.paper, ...shadows.md },
  lookName: { fontFamily: fonts.bold, fontSize: 14, color: colors.loam900 },
  chatBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.prune600, alignItems: 'center', justifyContent: 'center' },
  chatBadgeText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.white },
})
