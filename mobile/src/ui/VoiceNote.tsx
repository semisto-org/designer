// A spoken message (« Message vocal »): heard in the discussion
// (VoiceNote), and recorded in place of the message box (VoiceRecorderBar).
import { useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native'
import { haptics } from '@/lib/haptics'
import { t } from '@/lib/i18n'
import { clock } from '@/lib/visit-core'
import { BARS_SHOWN, useVoicePlayback, voicePlayer, type VoiceRecorder } from '@/lib/voice'
import { MAX_SECONDS, MIN_SECONDS } from '@/lib/voice-core'
import { Icon } from './Icon'
import { IconButton } from './kit'
import { colors, fonts, radius, space, touch, type } from './theme'

/** « 1,5× »: how fast it plays. */
const times = (speed: number) => `${String(speed).replace('.', ',')}×`

/** The outline of a sound: what was heard (`played`, 0 to 1) in full colour. */
function Bars({ peaks, played }: { peaks: number[]; played: number }) {
  return (
    <View style={s.bars} pointerEvents="none">
      {peaks.map((peak, i) => (
        <View key={i} style={[s.bar, { height: `${Math.max(10, peak)}%` }, (i + 0.5) / peaks.length <= played && s.barHeard]} />
      ))}
    </View>
  )
}

/** Play it, touch the bars to move in it, listen faster. */
export function VoiceNote({ id, sound, seconds, peaks, online }: {
  /** Names it for the shared player. */
  id: string; sound: { file: string } | { url: string }; seconds: number; peaks: number[]; online: boolean
}) {
  const playback = useVoicePlayback()
  const [width, setWidth] = useState(0)
  const mine = playback.key === id
  const playing = mine && playback.playing
  const position = mine ? playback.position : 0

  const toggle = () => {
    haptics.tap()
    voicePlayer.toggle(id, sound).catch(() => Alert.alert(t(online ? 'mobile.chat.voice.unplayable' : 'mobile.chat.voice.offline')))
  }
  const step = ({ nativeEvent }: AccessibilityActionEvent) =>
    voicePlayer.seek(id, Math.min(seconds, Math.max(0, position + (nativeEvent.actionName === 'increment' ? 5 : -5))))

  return (
    <View style={s.note}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ busy: mine && playback.loading }}
        accessibilityLabel={playing ? t('mobile.chat.voice.pause') : t('mobile.chat.voice.play', { time: clock(seconds) })}
        style={({ pressed }) => [s.play, pressed && { transform: [{ scale: 0.96 }] }]}>
        {mine && playback.loading ? <ActivityIndicator color={colors.white} /> : <Icon name={playing ? 'pause' : 'play'} size={22} color={colors.white} />}
      </Pressable>
      <Pressable style={s.track} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} hitSlop={{ top: 6, bottom: 6 }}
        onPress={(e) => { if (width > 0) voicePlayer.seek(id, (e.nativeEvent.locationX / width) * seconds) }}
        accessibilityRole="adjustable" accessibilityLabel={t('mobile.chat.voice.position')}
        accessibilityValue={{ text: `${clock(position)} / ${clock(seconds)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={step}>
        <Bars peaks={peaks} played={position / seconds} />
      </Pressable>
      <Text style={s.time} maxFontSizeMultiplier={1.2}>{clock(position > 0 ? position : seconds)}</Text>
      {mine && (
        <Pressable onPress={() => { haptics.select(); voicePlayer.changeSpeed() }} hitSlop={8} accessibilityRole="button"
          accessibilityLabel={t('mobile.chat.voice.speed', { speed: times(playback.speed) })} style={({ pressed }) => [s.speed, pressed && { opacity: 0.7 }]}>
          <Text style={s.speedLabel} maxFontSizeMultiplier={1.2}>{times(playback.speed)}</Text>
        </Pressable>
      )}
    </View>
  )
}

/** The message being recorded: give it up, or send it. */
export function VoiceRecorderBar({ recorder, onSend }: { recorder: VoiceRecorder; onSend: () => void }) {
  const { state, seconds, levels } = recorder
  const recording = state === 'recording'
  const ready = seconds >= MIN_SECONDS
  const full = state === 'stopped' && seconds >= MAX_SECONDS
  const status = t(full ? 'mobile.chat.voice.full' : state === 'stopped' ? 'mobile.chat.voice.stopped' : 'mobile.chat.voice.recording')
  return (
    <View style={{ gap: space.xs }}>
      <View style={s.recorder}>
        <IconButton icon="trash" size={touch.min} label={t('mobile.chat.voice.discard')} onPress={recorder.discard} />
        <View style={[s.dot, recording && { backgroundColor: colors.clay700 }]} />
        <Text style={s.clock} maxFontSizeMultiplier={1.2}>{clock(seconds)}</Text>
        <View style={s.track}><Bars peaks={[...Array<number>(Math.max(0, BARS_SHOWN - levels.length)).fill(0), ...levels]} played={1} /></View>
        <Pressable onPress={onSend} disabled={!ready} accessibilityRole="button" accessibilityLabel={t('mobile.chat.send')} accessibilityState={{ disabled: !ready }}
          style={({ pressed }) => [s.send, !ready && { backgroundColor: colors.loam100 }, pressed && { transform: [{ scale: 0.96 }] }]}>
          <Icon name="send" color={ready ? colors.white : colors.loam500} />
        </Pressable>
      </View>
      <Text style={s.status} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3}>{status}</Text>
    </View>
  )
}

const s = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: space.sm, width: 280, maxWidth: '100%', minHeight: touch.min },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.prune600, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1 },
  bars: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 1.5 },
  bar: { flex: 1, borderRadius: 2, backgroundColor: colors.prune200 },
  barHeard: { backgroundColor: colors.prune600 },
  time: { fontFamily: fonts.medium, fontSize: 14, color: colors.loam600, fontVariant: ['tabular-nums'], minWidth: 34, textAlign: 'right' },
  speed: { minWidth: 44, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.prune200, backgroundColor: colors.white },
  speedLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.prune700 },
  recorder: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.loam300 },
  clock: { fontFamily: fonts.bold, fontSize: 16, color: colors.loam900, fontVariant: ['tabular-nums'], minWidth: 40 },
  send: { width: touch.min, height: touch.min, borderRadius: touch.min / 2, backgroundColor: colors.prune600, alignItems: 'center', justifyContent: 'center' },
  status: { ...type.meta, color: colors.loam600 },
})
