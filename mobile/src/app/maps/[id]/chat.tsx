// « Discussion de la carte » on the phone: the map's live discussion, over
// the terrain. Swiped down, it only hides: the connection stays open and
// the messages loaded (lib/chat.ts), so it comes back at once.
//
// On the terrain, a message points at the place: « Ici » pins it where one
// stands (GPS), the camera joins a photo taken there, « # » cites an
// element (those around oneself first), « @ » calls someone. A pin or a
// cited element, tapped, shows it on the map.
//
// With nothing written, the send button is a microphone: a spoken message
// leaves with the spot and the photo already joined (lib/voice.ts).
//
// A message's thread opens in the same sheet, over the discussion, which
// stays mounted under it: its scroll and the message begun are kept.
import * as Linking from 'expo-linking'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ActivityIndicator, Alert, BackHandler, FlatList, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { chat, useChat } from '@/lib/chat'
import {
  chatFeatureLabel, citedIds, continues, documentPath, fileSize, insertToken, mainMessages, matchCitables, matchMembers, showsAsPicture, threadMessages, threadOf, threadSummaries, tokenizeChat, typedQuery,
  type Citable, type ChatDocument, type ChatMember, type ChatMessage, type ThreadSummary,
} from '@/lib/chat-core'
import { kindLabel } from '@/lib/elements'
import { continueList, formatBlocks, toggleLines, toggleMark, type Field, type Span } from '@/lib/format'
import { anchor, bearing, distance } from '@/lib/geo'
import { openDocument } from '@/lib/documents'
import { haptics } from '@/lib/haptics'
import { formatDate, formatTime, t } from '@/lib/i18n'
import { currentHeading, currentPositionWithAccuracy } from '@/lib/location'
import { outbox } from '@/lib/outbox'
import type { Op } from '@/lib/outbox-core'
import { takePhoto } from '@/lib/photos'
import { compass } from '@/lib/terrain'
import { canEdit, type Position } from '@/lib/types'
import { useVoiceRecorder, voicePlayer } from '@/lib/voice'
import { useMapBundle } from '@/state/useMapBundle'
import { useOnline, useOutbox } from '@/state/sync'
import { whereLabel } from '@/terrain/SheetContent'
import { Icon, type IconName } from '@/ui/Icon'
import { KeyboardAvoid } from '@/ui/KeyboardAvoid'
import { Body, Button, IconButton, MAX_FONT_SCALE, Notice } from '@/ui/kit'
import { RemoteImage } from '@/ui/RemoteImage'
import { VoiceNote, VoiceRecorderBar } from '@/ui/VoiceNote'
import { colors, fonts, radius, shadows, space, touch, type } from '@/ui/theme'

type Pending = Extract<Op, { type: 'chatMessage' }>
type Pin = { position: Position; accuracy: number | null }
type Shot = { file: string; position: Position | null; takenAt: string; heading: number | null }

const MAX_LENGTH = 4000

export default function ChatScreen() {
  const mapId = Number(useLocalSearchParams<{ id: string }>().id)
  const { bundle } = useMapBundle(mapId)
  const state = useChat()
  const online = useOnline()
  const insets = useSafeAreaInsets()
  const pending = useOutbox().ops.filter((op): op is Pending => op.type === 'chatMessage' && op.mapId === mapId)
  const [me, setMe] = useState<Position | null>(null)
  const [threadId, setThreadId] = useState<number | null>(null)
  const [focus, setFocus] = useState<number | null>(null)

  // Shown while this screen is in front; hidden (not closed) when it goes.
  useFocusEffect(useCallback(() => {
    chat.show(mapId)
    return () => { chat.hide(); voicePlayer.pause() }
  }, [mapId]))

  // Where one stands, for « à 12 m au nord » under each pin.
  useEffect(() => {
    let gone = false
    void currentPositionWithAccuracy().then((fix) => { if (!gone && fix) setMe(fix.position) })
    return () => { gone = true }
  }, [])

  const handles = useMemo(() => state.members.map((m) => m.handle), [state.members])
  const { messages, readAt, seenThreads } = state
  const main = useMemo(() => mainMessages(messages), [messages])
  const threads = useMemo(() => threadSummaries(messages, (id) => seenThreads[id] ?? readAt), [messages, seenThreads, readAt])
  const thread = useMemo(() => (threadId ? threadMessages(messages, threadId) : []), [messages, threadId])
  // Its first message can go while one reads it, when nobody had answered.
  const inThread = threadId !== null && thread.some((message) => message.id === threadId)
  const shownIn = (op: Pending) => (op.parentId && messages.some((message) => message.id === op.parentId) ? op.parentId : null)
  const waiting = [...threads].filter(([, summary]) => summary.unread > 0).sort(([, a], [, b]) => a.last.createdAt.localeCompare(b.last.createdAt))

  // What the open thread shows is seen.
  const lastInThread = thread[thread.length - 1]?.createdAt
  useEffect(() => {
    if (threadId && lastInThread) chat.seeThread(threadId, lastInThread)
  }, [threadId, lastInThread])

  // Android's back button leaves the thread before the discussion.
  useEffect(() => {
    if (!inThread) return
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setThreadId(null); return true })
    return () => back.remove()
  }, [inThread])

  // A pin tapped on the map, a notification: that message, in its thread if it answers one.
  useEffect(() => {
    if (!state.focusId || state.status !== 'ready') return
    setThreadId(threadOf(messages, state.focusId))
    setFocus(state.focusId)
    chat.clearFocus()
  }, [state.focusId, state.status, messages])

  const showOnMap = (focus: Parameters<typeof chat.focusMap>[0]) => {
    chat.focusMap(focus)
    router.back()
  }

  const remove = (message: ChatMessage) => {
    Alert.alert(t('mobile.chat.delete_title'), t('mobile.chat.delete_body'), [
      { text: t('mobile.common.cancel'), style: 'cancel' },
      {
        text: t('mobile.chat.delete'), style: 'destructive',
        onPress: () => { void chat.remove(mapId, message.id).catch(() => Alert.alert(t('mobile.chat.delete_failed'))) },
      },
    ])
  }

  const rowProps: RowProps = {
    mapId, handles, me, online,
    onFeature: (id) => showOnMap({ kind: 'feature', id }),
    onSpot: (position, messageId) => showOnMap({ kind: 'spot', position, messageId }),
    onPhoto: (photoId) => router.push({ pathname: '/maps/[id]/photo/[photoId]', params: { id: String(mapId), photoId: String(photoId) } }),
    onDocument: (document) => showsAsPicture(document)
      ? router.push({ pathname: '/maps/[id]/document/[documentId]', params: { id: String(mapId), documentId: String(document.id), title: document.title } })
      : void openDocument(mapId, document.id).catch(() => Alert.alert(t(online ? 'mobile.chat.document_failed' : 'mobile.chat.document_offline'))),
    onRemove: remove,
  }

  const editable = !!bundle && canEdit(bundle.map)
  const closed = state.status === 'closed' || (bundle && bundle.map.chat === false)

  const composer = (parentId: number | null) => bundle && (
    <Composer mapId={mapId} parentId={parentId} members={state.members} me={me} canPhoto={editable}
      citables={bundle.features.filter((f) => f.properties.status !== 'rejected').map((f) => ({
        id: f.id, layer: f.properties.layer, label: chatFeatureLabel(f.properties, kindLabel(f.properties.kind)),
        meters: me ? distance(me, anchor(f.geometry)) : null,
      }))}
      bottomInset={insets.bottom} onMe={setMe} />
  )

  return (
    <KeyboardAvoid style={s.screen} reserved={Math.max(0, insets.bottom - space.sm)}>
      <View style={[s.header, { paddingTop: Platform.OS === 'android' ? insets.top + space.sm : space.md }]}>
        {inThread && <IconButton icon="back" size={touch.min} label={t('mobile.chat.thread_back')} onPress={() => setThreadId(null)} />}
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={s.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t(inThread ? 'mobile.chat.thread' : 'mobile.chat.title')}</Text>
          <View style={s.headerLine}>
            <View style={[s.liveDot, { backgroundColor: state.live && online ? colors.leaf500 : colors.loam300 }]} />
            <Text style={s.meta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {[bundle?.map.name, state.live && online ? t('mobile.chat.live') : t('mobile.chat.not_live')].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </View>
        <IconButton icon="hide" size={touch.min} label={t('mobile.chat.hide')} onPress={() => router.back()} />
      </View>

      {closed ? (
        <View style={s.center}><Body muted>{t('mobile.chat.closed')}</Body></View>
      ) : state.status === 'loading' || state.status === 'idle' ? (
        <View style={s.center}><ActivityIndicator color={colors.prune600} /></View>
      ) : state.status === 'failed' ? (
        <View style={[s.center, { gap: space.md }]}>
          <Body muted>{online ? t('mobile.chat.failed') : t('mobile.chat.offline')}</Body>
          {online && <Button variant="secondary" label={t('mobile.chat.retry')} onPress={() => chat.reload(mapId)} />}
        </View>
      ) : (
        <>
          <View style={inThread ? s.hidden : s.fill}>
            <MessageList messages={main} pending={pending.filter((op) => !shownIn(op))} focusId={inThread ? null : focus} threads={threads} onOpenThread={setThreadId} {...rowProps} />
            {waiting.length > 0 && (
              <Pressable onPress={() => { haptics.select(); setThreadId(waiting[0][0]) }} accessibilityRole="button" style={({ pressed }) => [s.newReplies, pressed && { opacity: 0.8 }]}>
                <Icon name="chat" size={18} color={colors.prune700} />
                <Text style={s.newRepliesLabel} maxFontSizeMultiplier={1.3}>{t('mobile.chat.waiting_replies', { count: waiting.reduce((sum, [, summary]) => sum + summary.unread, 0) })}</Text>
                <Icon name="next" size={18} color={colors.prune700} />
              </Pressable>
            )}
            {composer(null)}
          </View>
          {inThread && (
            <View key={threadId} style={s.fill}>
              <MessageList messages={thread} pending={pending.filter((op) => shownIn(op) === threadId)} focusId={focus} firstId={threadId} {...rowProps} />
              {composer(threadId)}
            </View>
          )}
        </>
      )}
    </KeyboardAvoid>
  )
}

/** What every row needs, in the discussion as in a thread. */
type RowProps = {
  mapId: number; handles: string[]; me: Position | null; online: boolean
  onFeature: (id: number) => void; onSpot: (position: Position, messageId: number) => void; onPhoto: (photoId: number) => void
  onDocument: (document: ChatDocument) => void; onRemove: (message: ChatMessage) => void
}

/** The messages of the discussion, or of one thread (`firstId`), the ones still in the outbox last. */
function MessageList({ messages, pending, focusId, threads, onOpenThread, firstId, online, onRemove, onSpot, ...row }: RowProps & {
  messages: ChatMessage[]; pending: Pending[]; focusId: number | null
  threads?: Map<number, ThreadSummary>; onOpenThread?: (id: number) => void; firstId?: number
}) {
  const list = useRef<FlatList<Row>>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  // Newest first, for an inverted list: the latest message sits above the composer.
  const rows = useMemo<Row[]>(() => {
    const sent: Row[] = messages.map((message, index) => ({ key: `m${message.id}`, message, previous: messages[index - 1] }))
    const waiting: Row[] = pending.map((op) => ({ key: op.id, op }))
    return [...sent, ...waiting].reverse()
  }, [messages, pending])

  // The message to show, in view and marked.
  const shown = useRef<number | null>(null)
  useEffect(() => {
    if (!focusId || shown.current === focusId) return
    const index = rows.findIndex((item) => 'message' in item && item.message.id === focusId)
    if (index < 0) return
    shown.current = focusId
    setHighlight(focusId)
    setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true }), 250)
  }, [focusId, rows])

  return (
    <FlatList
      ref={list}
      inverted
      style={s.fill}
      data={rows}
      keyExtractor={(item) => item.key}
      contentContainerStyle={[s.list, firstId !== undefined && s.fromTop]}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      onScrollToIndexFailed={() => undefined}
      ListFooterComponent={rows.length === 0 || firstId ? null : <Text style={s.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t('mobile.chat.beginning')}</Text>}
      ListEmptyComponent={<EmptyChat />}
      renderItem={({ item }) => 'message' in item
        ? <MessageRow {...row} message={item.message} previous={item.previous} highlighted={item.message.id === highlight}
            thread={threads?.get(item.message.id)}
            onOpenThread={onOpenThread && (() => { haptics.select(); onOpenThread(item.message.id) })}
            online={online} onSpot={(position) => onSpot(position, item.message.id)}
            onLongPress={item.message.canDelete ? () => onRemove(item.message) : undefined} />
        : <PendingRow op={item.op} online={online} />}
    />
  )
}

type Row = { key: string; message: ChatMessage; previous?: ChatMessage } | { key: string; op: Pending }

function EmptyChat() {
  // The inverted list turns its empty view upside down too.
  return (
    <View style={[s.empty, { transform: [{ scaleY: -1 }] }]}>
      <Text style={s.hand} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t('mobile.chat.empty_title')}</Text>
      <Body muted>{t('mobile.chat.empty_body')}</Body>
    </View>
  )
}

function MessageRow({ mapId, message, previous, handles, me, online, highlighted, thread, onOpenThread, onFeature, onSpot, onPhoto, onDocument, onLongPress }: {
  mapId: number; message: ChatMessage; previous?: ChatMessage; handles: string[]; me: Position | null; online: boolean; highlighted: boolean
  onFeature: (id: number) => void; onSpot: (position: Position) => void; onPhoto: (photoId: number) => void
  onDocument: (document: ChatDocument) => void; onLongPress?: () => void
  /** Its answers, when it has some; `onOpenThread` is absent inside a thread. */
  thread?: ThreadSummary; onOpenThread?: () => void
}) {
  const same = continues(previous, message)
  const newDay = !previous || previous.createdAt.slice(0, 10) !== message.createdAt.slice(0, 10)
  const features = message.features ?? []
  const tokens = tokenizeChat(message.body, handles, features)
  const where = message.location
    ? me
      ? (() => {
          const meters = distance(me, message.location)
          return meters < 8 ? t('mobile.chat.pinned_here') : whereLabel(meters, compass(bearing(me, message.location)))
        })()
      : t('mobile.chat.pinned')
    : null
  if (message.deleted) {
    return (
      <View>
        {newDay && <Text style={s.day} maxFontSizeMultiplier={MAX_FONT_SCALE}>{formatDate(message.createdAt)}</Text>}
        <View style={[s.message, highlighted && s.highlighted]}>
          <Text style={s.gone} maxFontSizeMultiplier={MAX_FONT_SCALE}>{message.body}</Text>
          {onOpenThread && <ThreadLine thread={thread} onPress={onOpenThread} />}
        </View>
      </View>
    )
  }
  return (
    <View>
      {newDay && <Text style={s.day} maxFontSizeMultiplier={MAX_FONT_SCALE}>{formatDate(message.createdAt)}</Text>}
      <Pressable onLongPress={onLongPress} delayLongPress={400}
        accessibilityHint={onLongPress ? t('mobile.chat.delete_hint') : undefined}
        style={[s.message, message.canEdit && s.mine, highlighted && s.highlighted, same && !newDay && { marginTop: -space.sm + 2 }]}>
        {(!same || newDay) && (
          <Text style={s.author} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {message.canEdit ? t('mobile.chat.you') : message.author.name}
            <Text style={s.time}>  {message.agent ? `${t('mobile.chat.by_agent', { name: message.agent.requestedBy })} · ` : ''}{formatTime(message.createdAt)}{message.editedAt ? ` · ${t('mobile.chat.edited')}` : ''}</Text>
          </Text>
        )}
        {message.voice && <VoiceNote id={`m${message.id}`} sound={message.voice} seconds={message.voice.seconds} peaks={message.voice.peaks} online={online} />}
        <FormattedMessage body={message.body} render={(text) => tokenizeChat(text, handles, features).map((token, i) => {
          if (token.kind === 'mention') return <Text key={i} style={s.mention}>{token.value}</Text>
          if (token.kind === 'feature' && token.id) return <Text key={i} style={s.cited} onPress={() => onFeature(token.id)} accessibilityRole="link">{token.value}</Text>
          if (token.kind === 'link') return <Text key={i} style={s.link} onPress={() => void Linking.openURL(token.value)} accessibilityRole="link">{token.value}</Text>
          return <Text key={i}>{token.value}</Text>
        })} />
        {message.photo && (
          <Pressable onPress={() => onPhoto(message.photo!.id)} accessibilityRole="imagebutton" accessibilityLabel={message.photo.caption ?? t('mobile.chat.photo')}>
            <RemoteImage path={`/maps/${mapId}/photos/${message.photo.id}/image?size=thumb`} style={s.photo} />
            {message.photo.video && <View style={s.play} pointerEvents="none"><Text style={s.playMark}>▶</Text></View>}
          </Pressable>
        )}
        {message.document && <DocumentAttachment mapId={mapId} document={message.document} onPress={() => onDocument(message.document!)} />}
        {(where || features.some((f) => !tokens.some((tk) => tk.kind === 'feature' && tk.id === f.id))) && (
          <View style={s.chips}>
            {where && message.location && <PointChip icon="point" label={where} onPress={() => onSpot(message.location!)} />}
            {features.filter((f) => !tokens.some((tk) => tk.kind === 'feature' && tk.id === f.id)).map((f) => (
              <PointChip key={f.id} icon="plant" label={f.name} onPress={() => onFeature(f.id)} />
            ))}
          </View>
        )}
        {message.applause.count > 0 && (
          <Text style={s.time} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t('mobile.chat.applause', { count: message.applause.count })}</Text>
        )}
        {onOpenThread && <ThreadLine thread={thread} onPress={onOpenThread} />}
      </Pressable>
    </View>
  )
}

/** Under a message: « Répondre », or how many answered and what is new there. */
function ThreadLine({ thread, onPress }: { thread?: ThreadSummary; onPress: () => void }) {
  const label = thread ? t('mobile.chat.replies', { count: thread.count }) : t('mobile.chat.reply')
  const fresh = thread && thread.unread > 0 ? t('mobile.chat.new_replies', { count: thread.unread }) : null
  return (
    <Pressable onPress={onPress} hitSlop={{ top: 4, bottom: 10, left: 8, right: 16 }} accessibilityRole="button"
      accessibilityLabel={[label, fresh].filter(Boolean).join(', ')} accessibilityHint={t('mobile.chat.thread_open')}
      style={({ pressed }) => [s.thread, pressed && { opacity: 0.7 }]}>
      <Icon name={thread ? 'chat' : 'reply'} size={16} color={colors.prune700} />
      <Text style={s.threadLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
      {fresh && <Text style={s.threadNew} maxFontSizeMultiplier={1.3}>{fresh}</Text>}
    </Pressable>
  )
}

/**
 * A file joined on the website: a picture shows as itself (tap to read it
 * in full), anything else as a card with its name and weight that opens it.
 */
function DocumentAttachment({ mapId, document, onPress }: { mapId: number; document: ChatDocument; onPress: () => void }) {
  if (showsAsPicture(document)) {
    return (
      <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={`${document.title}, ${t('mobile.chat.document_view')}`}>
        <RemoteImage path={documentPath(mapId, document.id, 'thumb')} style={s.photo} />
      </Pressable>
    )
  }
  const size = fileSize(document.byteSize)
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${document.title}, ${t('mobile.chat.document_open')}`}
      style={({ pressed }) => [s.file, pressed && { opacity: 0.8 }]}>
      <Icon name="document" size={24} color={colors.prune700} />
      <View style={{ flex: 1 }}>
        <Text style={s.fileName} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{document.filename || document.title}</Text>
        {size && <Text style={s.time} maxFontSizeMultiplier={MAX_FONT_SCALE}>{size}</Text>}
      </View>
    </Pressable>
  )
}

function PendingRow({ op, online }: { op: Pending; online: boolean }) {
  return (
    <View style={[s.message, s.mine, s.waiting]}>
      <Text style={s.author} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {t('mobile.chat.you')}
        <Text style={s.time}>  {op.error ? t('mobile.chat.refused') : online ? t('mobile.chat.sending') : t('mobile.chat.waiting')}</Text>
      </Text>
      {op.voice && <VoiceNote id={op.id} sound={{ file: op.voice.file }} seconds={op.voice.seconds} peaks={op.voice.peaks} online={online} />}
      <FormattedMessage body={op.body} render={(text) => text} />
      {op.photo && <RemoteImage local={op.photo} style={s.photo} />}
      {op.lng !== null && <View style={s.chips}><PointChip icon="point" label={t('mobile.chat.pinned')} /></View>}
      {op.error && (
        <View style={[s.chips, { marginTop: space.xs }]}>
          <Button variant="secondary" label={t('mobile.outbox.retry')} onPress={() => outbox.retry(op.id)} />
          <Button variant="danger" label={t('mobile.outbox.discard')} onPress={() => outbox.discard(op.id)} />
        </View>
      )}
    </View>
  )
}

/** The words of a message with their formatting; `render` draws each plain stretch (mentions, elements, links). */
function FormattedMessage({ body, render }: { body: string; render: (text: string) => ReactNode }) {
  const blocks = useMemo(() => formatBlocks(body), [body])
  const inline = (spans: Span[]) => spans.map((span, i) => (
    <Text key={i} style={span.marks.map((mark) => s[mark])}>{span.marks.includes('code') ? span.text : render(span.text)}</Text>
  ))
  // A spoken message has no words.
  if (!body) return null
  return (
    <View style={s.blocks}>
      {blocks.map((block, i) => {
        if (block.kind === 'text') return <Text key={i} style={s.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>{inline(block.spans)}</Text>
        if (block.kind === 'quote') return <View key={i} style={s.quote}><Text style={[s.body, s.quoted]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{inline(block.spans)}</Text></View>
        return (
          <View key={i} style={s.items}>
            {block.items.map((item, j) => (
              <View key={j} style={s.item}>
                <Text style={[s.body, s.marker]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{block.kind === 'bullets' ? '•' : `${block.start + j}.`}</Text>
                <Text style={[s.body, s.itemText]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{inline(item)}</Text>
              </View>
            ))}
          </View>
        )
      })}
    </View>
  )
}

function FormatButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.formatButton, pressed && { backgroundColor: colors.prune50 }]}>
      <Icon name={icon} size={20} color={colors.prune700} />
    </Pressable>
  )
}

function PointChip({ icon, label, onPress, active, onRemove }: { icon: IconName; label: string; onPress?: () => void; active?: boolean; onRemove?: () => void }) {
  return (
    <Pressable onPress={onRemove ?? onPress} disabled={!onPress && !onRemove} accessibilityRole="button"
      accessibilityLabel={onRemove ? `${label}, ${t('mobile.chat.remove')}` : label}
      style={({ pressed }) => [s.chip, active && s.chipActive, pressed && { opacity: 0.8 }]} hitSlop={4}>
      <Icon name={icon} size={16} color={active ? colors.white : colors.prune700} />
      <Text style={[s.chipLabel, active && { color: colors.white }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
      {onRemove && <Icon name="close" size={16} color={active ? colors.white : colors.prune700} />}
    </Pressable>
  )
}

function Composer({ mapId, parentId, members, citables, me, canPhoto, bottomInset, onMe }: {
  mapId: number; parentId: number | null; members: ChatMember[]; citables: Citable[]; me: Position | null; canPhoto: boolean; bottomInset: number; onMe: (position: Position) => void
}) {
  const [text, setText] = useState('')
  const [cursor, setCursor] = useState(0)
  const [pin, setPin] = useState<Pin | null>(null)
  const [locating, setLocating] = useState(false)
  const [shot, setShot] = useState<Shot | null>(null)
  const [formatting, setFormatting] = useState(false)
  // What is selected, and where to put the cursor after a rewrite (given to the field once, then it is free again).
  const selection = useRef({ start: 0, end: 0 })
  const [placed, setPlaced] = useState<{ start: number; end: number } | undefined>()
  const cited = useRef(new Map<number, string>())
  const input = useRef<TextInput>(null)

  const query = typedQuery(text, cursor)
  const featureMatches = query?.sign === '#' ? matchCitables(citables, query.query) : []
  const memberMatches = query?.sign === '@' ? matchMembers(members, query.query) : []

  const applyFormat = (change: (field: Field) => Field) => {
    const next = change({ text, ...selection.current })
    if (next.text.length > MAX_LENGTH) return
    place(next.text, next.start, next.end)
    haptics.select()
  }

  const place = (body: string, start: number, end: number) => {
    setText(body)
    setCursor(end)
    selection.current = { start, end }
    setPlaced({ start, end })
  }

  // A line break inside a list starts the next item. The phone tells the new
  // selection before the text (iPhone) or after it (Android).
  const onType = (typed: string) => {
    const { start } = selection.current
    const at = [start, start - 1].find((i) => typed[i] === '\n' && typed.slice(0, i) + typed.slice(i + 1) === text)
    const list = at === undefined ? null : continueList(typed, at + 1)
    if (list && list.text.length <= MAX_LENGTH) place(list.text, list.cursor, list.cursor)
    else setText(typed)
  }

  const choose = (token: string) => {
    if (!query) return
    const next = insertToken(text, query, token)
    setText(next.text)
    setCursor(next.cursor)
    haptics.select()
  }

  const pinHere = async () => {
    if (pin) { setPin(null); return }
    setLocating(true)
    const fix = await currentPositionWithAccuracy()
    setLocating(false)
    if (!fix) { Alert.alert(t('mobile.chat.no_position')); return }
    setPin({ position: fix.position, accuracy: fix.accuracy })
    onMe(fix.position)
    haptics.success()
  }

  const photo = async () => {
    if (shot) { setShot(null); return }
    const taken = await takePhoto()
    if (!taken) return
    setShot({ file: taken.file, position: taken.position, takenAt: taken.takenAt, heading: taken.heading ?? (await currentHeading()) })
    // A photo taken here pins the message where it was taken.
    if (!pin && taken.position) setPin({ position: taken.position, accuracy: null })
  }

  /** The spot and the photo that leave with the message. */
  const joined = () => ({
    lng: pin?.position[0] ?? null, lat: pin?.position[1] ?? null,
    photo: shot?.file ?? null, takenAt: shot?.takenAt ?? null, heading: shot?.heading ?? null,
  })

  const send = () => {
    const body = text.trim()
    if (!body) return
    outbox.add({
      type: 'chatMessage', mapId, body, featureIds: citedIds(body, cited.current), ...joined(), parentId,
    })
    haptics.tap()
    setText('')
    setCursor(0)
    setPin(null)
    setShot(null)
    cited.current = new Map()
  }

  const recorder = useVoiceRecorder((reason) => Alert.alert(t(`mobile.chat.voice.${reason}`)))

  // The text begun stays in the box: what was said is a message of its own.
  const sendVoice = async () => {
    const voice = await recorder.finish()
    if (!voice) return
    outbox.add({ type: 'chatMessage', mapId, body: '', featureIds: [], ...joined(), parentId, voice })
    haptics.tap()
    setPin(null)
    setShot(null)
  }

  const placeholder = t(parentId ? 'mobile.chat.thread_placeholder' : 'mobile.chat.placeholder')
  const pinLabel = pin
    ? pin.accuracy ? t('mobile.chat.pin_set_accuracy', { meters: String(Math.round(pin.accuracy)) }) : t('mobile.chat.pin_set')
    : t('mobile.chat.pin')

  return (
    <View style={[s.composer, { paddingBottom: Math.max(bottomInset, space.sm) }]}>
      {(featureMatches.length > 0 || memberMatches.length > 0) && (
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={s.suggestions}
          accessibilityLabel={query?.sign === '#' ? t('mobile.chat.suggest_features') : t('mobile.chat.suggest_people')}>
          {featureMatches.map((item) => (
            <PointChip key={item.id} icon="plant"
              label={item.meters != null && item.meters < 1000 ? `${item.label} · ${Math.round(item.meters)} m` : item.label}
              onPress={() => { cited.current.set(item.id, item.label); choose(`#${item.label}`) }} />
          ))}
          {memberMatches.map((member) => (
            <PointChip key={member.id} icon="person" label={member.name} onPress={() => choose(`@${member.handle}`)} />
          ))}
        </ScrollView>
      )}
      {shot && (
        <View style={s.attached}>
          <RemoteImage local={shot.file} style={s.attachedPhoto} />
          <Text style={[s.meta, { flex: 1 }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t('mobile.chat.photo_attached')}</Text>
          <IconButton icon="close" size={touch.min} label={t('mobile.chat.photo_remove')} onPress={() => setShot(null)} />
        </View>
      )}
      <View style={s.tools}>
        <PointChip icon={locating ? 'sending' : 'point'} label={pinLabel} active={!!pin} onPress={() => void pinHere()} />
        {canPhoto && <PointChip icon="photo" label={shot ? t('mobile.chat.photo_ready') : t('mobile.chat.photo')} active={!!shot} onPress={() => void photo()} />}
        {recorder.state === 'idle' && (
          <Pressable onPress={() => { haptics.select(); setFormatting(!formatting) }} accessibilityRole="button" accessibilityLabel={t('mobile.chat.format.title')}
            accessibilityState={{ expanded: formatting }} hitSlop={4} style={({ pressed }) => [s.chip, formatting && s.chipActive, pressed && { opacity: 0.8 }]}>
            <Icon name="format" size={18} color={formatting ? colors.white : colors.prune700} />
          </Pressable>
        )}
        {!me && !pin && <Text style={s.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t('mobile.chat.tools_hint')}</Text>}
      </View>
      {formatting && recorder.state === 'idle' && (
        <View style={s.formatBar} accessibilityRole="toolbar" accessibilityLabel={t('mobile.chat.format.title')}>
          <FormatButton icon="bold" label={t('mobile.chat.format.bold')} onPress={() => applyFormat((field) => toggleMark(field, '**'))} />
          <FormatButton icon="italic" label={t('mobile.chat.format.italic')} onPress={() => applyFormat((field) => toggleMark(field, '*'))} />
          <FormatButton icon="strike" label={t('mobile.chat.format.strike')} onPress={() => applyFormat((field) => toggleMark(field, '~~'))} />
          <FormatButton icon="bullets" label={t('mobile.chat.format.bullets')} onPress={() => applyFormat((field) => toggleLines(field, 'bullets'))} />
          <FormatButton icon="numbers" label={t('mobile.chat.format.numbers')} onPress={() => applyFormat((field) => toggleLines(field, 'numbers'))} />
          <FormatButton icon="quote" label={t('mobile.chat.format.quote')} onPress={() => applyFormat((field) => toggleLines(field, 'quote'))} />
        </View>
      )}
      {recorder.state !== 'idle' && <VoiceRecorderBar recorder={recorder} onSend={() => void sendVoice()} />}
      <View style={recorder.state === 'idle' ? s.inputRow : s.hidden}>
        <TextInput ref={input} value={text} multiline maxLength={MAX_LENGTH}
          onChangeText={onType} selection={placed}
          onSelectionChange={(e) => { selection.current = e.nativeEvent.selection; setCursor(e.nativeEvent.selection.end); setPlaced(undefined) }}
          placeholder={placeholder} placeholderTextColor={colors.loam400} maxFontSizeMultiplier={MAX_FONT_SCALE}
          style={s.input} accessibilityLabel={placeholder} />
        {text.trim() ? (
          <Pressable onPress={send} accessibilityRole="button" accessibilityLabel={t('mobile.chat.send')}
            style={({ pressed }) => [s.send, pressed && { transform: [{ scale: 0.96 }] }]}>
            <Icon name="send" color={colors.white} />
          </Pressable>
        ) : (
          <Pressable onPress={() => { haptics.tap(); Keyboard.dismiss(); void recorder.start() }} accessibilityRole="button" accessibilityLabel={t('mobile.chat.voice.record')}
            style={({ pressed }) => [s.send, s.microphone, pressed && { transform: [{ scale: 0.96 }] }]}>
            <Icon name="sound" color={colors.prune700} />
          </Pressable>
        )}
      </View>
    </View>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.loam50 },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.md,
    borderBottomWidth: 1, borderBottomColor: colors.loam200, backgroundColor: colors.paper,
  },
  title: { ...type.title, color: colors.loam900 },
  headerLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  meta: { ...type.meta, color: colors.loam600 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  fill: { flex: 1 },
  hidden: { display: 'none' },
  // A short thread starts at the top, under its title (the list is upside down).
  fromTop: { justifyContent: 'flex-end' },
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  hint: { ...type.meta, color: colors.loam500, textAlign: 'center', paddingVertical: space.md },
  empty: { flex: 1, justifyContent: 'center', gap: space.sm, paddingVertical: space.xxl },
  hand: { ...type.hand, fontSize: 24, lineHeight: 28, color: colors.prune700 },
  day: { ...type.label, color: colors.loam500, textAlign: 'center', marginVertical: space.sm },
  message: {
    alignSelf: 'flex-start', maxWidth: '88%', gap: space.xs, padding: space.md, borderRadius: radius.lg,
    backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.loam200, ...shadows.xs,
  },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.prune50, borderColor: colors.prune100 },
  waiting: { opacity: 0.85, borderStyle: 'dashed', borderColor: colors.prune300 },
  highlighted: { borderColor: colors.humus400, borderWidth: 2 },
  author: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.loam800 },
  time: { fontFamily: fonts.body, fontSize: 14, color: colors.loam500 },
  body: { ...type.body, color: colors.loam900 },
  blocks: { gap: space.xs },
  bold: { fontFamily: fonts.bold },
  // Inter ships upright here: the phone slants it.
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through', color: colors.loam500 },
  code: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 14, backgroundColor: colors.loam100 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.loam300, paddingLeft: space.sm },
  quoted: { color: colors.loam600 },
  items: { gap: 2 },
  item: { flexDirection: 'row', gap: space.sm },
  marker: { color: colors.loam500, minWidth: 14, textAlign: 'right' },
  itemText: { flexShrink: 1 },
  mention: { fontFamily: fonts.bold, color: colors.prune700 },
  cited: { fontFamily: fonts.bold, color: colors.leaf700, textDecorationLine: 'underline' },
  link: { color: colors.prune700, textDecorationLine: 'underline' },
  photo: { width: 220, height: 165, borderRadius: radius.md, marginTop: space.xs },
  file: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: touch.min, maxWidth: 280, marginTop: space.xs,
    paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.prune200, backgroundColor: colors.white,
  },
  fileName: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20, color: colors.prune700 },
  play: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  playMark: { color: colors.white, fontSize: 32 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  chip: {
    minHeight: 40, maxWidth: 280, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md,
    borderRadius: radius.pill, borderWidth: 1, borderColor: colors.prune200, backgroundColor: colors.paper,
  },
  chipActive: { backgroundColor: colors.prune600, borderColor: colors.prune600 },
  chipLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.prune700, flexShrink: 1 },
  thread: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, marginBottom: -space.xs },
  threadLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.prune700 },
  threadNew: { fontFamily: fonts.bold, fontSize: 14, color: colors.white, backgroundColor: colors.prune600, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: space.sm, paddingVertical: 1 },
  gone: { ...type.body, color: colors.loam500 },
  newReplies: {
    minHeight: touch.min, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, marginHorizontal: space.md, marginVertical: space.sm,
    borderRadius: radius.pill, backgroundColor: colors.prune50, borderWidth: 1, borderColor: colors.prune100,
  },
  newRepliesLabel: { fontFamily: fonts.bold, fontSize: 14, color: colors.prune700 },
  composer: { borderTopWidth: 1, borderTopColor: colors.loam200, backgroundColor: colors.paper, paddingTop: space.sm, paddingHorizontal: space.md, gap: space.sm },
  suggestions: { gap: space.sm, paddingVertical: 2 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  formatBar: { flexDirection: 'row', justifyContent: 'space-between', borderRadius: radius.control, borderWidth: 1, borderColor: colors.loam200, backgroundColor: colors.white },
  formatButton: { flexGrow: 1, height: touch.min, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control },
  attached: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  attachedPhoto: { width: 56, height: 56, borderRadius: radius.md },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1, minHeight: touch.min, maxHeight: 140, borderRadius: radius.control, borderWidth: 1, borderColor: colors.loam300,
    backgroundColor: colors.white, paddingHorizontal: space.md, paddingTop: 12, paddingBottom: 12, fontSize: 16, fontFamily: fonts.body, color: colors.loam900,
  },
  send: { width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.prune600, alignItems: 'center', justifyContent: 'center' },
  microphone: { backgroundColor: colors.prune50, borderWidth: 1, borderColor: colors.prune200 },
})
