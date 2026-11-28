// The faces of the people on this map right now (website or phone), each
// ringed with their colour, on a paper label over the map. A tap says where
// each one is. Hidden when nobody else is there.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { t } from '@/lib/i18n'
import { usePresence } from '@/lib/presence'
import { colorFor, initials, type Peer } from '@/lib/presence-core'
import { toast } from '@/ui/Toast'
import { colors, fonts, radius, shadows, space } from '@/ui/theme'

const SHOWN = 3

export function whereOf(peer: Peer): string {
  if (peer.device === 'phone') return t('mobile.live.on_phone')
  if (peer.page === 'map') return t('mobile.live.on_map')
  return t('mobile.live.on_view')
}

export function PresenceFaces({ top, left }: { top: number; left: number }) {
  const { people } = usePresence()
  if (people.length === 0) return null
  const shown = people.slice(0, SHOWN)
  const hidden = people.length - shown.length
  const names = people.map((p) => p.user.name.split(' ')[0]).join(', ')
  const tell = () => toast(t('mobile.live.title'), { tone: 'info', body: people.map((p) => `${p.user.name} · ${whereOf(p)}`).join('\n') })

  return (
    <Pressable style={[s.box, { top, left }]} onPress={tell} hitSlop={6}
      accessibilityRole="button" accessibilityLabel={t('mobile.live.label', { names })}>
      <View style={s.faces}>
        {shown.map((p, i) => (
          <View key={p.client} style={[s.ring, { backgroundColor: colorFor(p.user.id), marginLeft: i === 0 ? 0 : -8, opacity: p.page === 'map' ? 1 : 0.6 }]}>
            <View style={s.face}><Text style={s.initials} maxFontSizeMultiplier={1.1}>{initials(p.user.name)}</Text></View>
          </View>
        ))}
      </View>
      {hidden > 0 && <Text style={s.more} maxFontSizeMultiplier={1.2}>+{hidden}</Text>}
    </Pressable>
  )
}

const s = StyleSheet.create({
  box: {
    position: 'absolute', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4,
    backgroundColor: colors.paper, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.loam200, ...shadows.xs,
  },
  faces: { flexDirection: 'row', alignItems: 'center' },
  ring: { width: 30, height: 30, borderRadius: 15, padding: 2, borderWidth: 1, borderColor: colors.paper },
  face: { flex: 1, borderRadius: 13, backgroundColor: colors.loam100, alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: fonts.bold, fontSize: 12, color: colors.loam800 },
  more: { fontFamily: fonts.bold, fontSize: 13, color: colors.loam600, paddingRight: space.xs },
})
