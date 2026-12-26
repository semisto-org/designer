import type { PlanKind } from '@/types/territories'
import { birds, figure, house, village } from './figures'
import { cover, earth, flow, fringe, hills, rain, runoff, sky, soak, water } from './land'
import { INK, PAPER, WASH, mix } from './palette'
import { grown, herbs, plant, reeds, roots, type Plant } from './plants'
import { hard, profile, type Pt, type Sheet } from './sheet'

export type SketchKind = PlanKind | 'alley'

/**
 * What is planted, row by row, each going back into the land: « names in turn, x, grown height, from which
 * depth, to which, every so often ». A row after a « ! » is already grown, whatever the sheet's age.
 */
function grove(s: Sheet, rows: string) {
  const all = rows.split(';').flatMap((line) => {
    const words = line.trim().split(/\s+/)
    const age = words[0] !== '!'
    const names = words.filter((word) => /^[a-z]/.test(word)) as Plant[]
    const [x, high, from, to = from, step = 1] = words.slice(names.length + (age ? 0 : 1)).map(Number)
    return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => ({ name: names[i % names.length], x, high, z: from + i * step, age }))
  })
  for (const { name, x, high, z, age } of all.sort((a, b) => b.z - a.z)) plant(s, name, x, high, { z, age })
}

/** Where to point at in a plant's crown, at the age it has. */
const crown = (s: Sheet, name: Plant, x: number, high: number, z = 0, share = 0.8): Pt => s.at(x, z, Math.max(16, high * grown(s, name) * share))

const DRAW: Record<SketchKind, (s: Sheet) => void> = {
  basin(s) {
    s.ground = profile('-400 142 10 157 100 162 146 165 160 162 232 126 242 122 272 122 282 126 344 166 358 171 440 177 740 192')
    s.eye = [190, 66]
    sky(s)
    hills(s, 96, 18)
    // The other side of the valley, that the dam leans on.
    s.seed(3)
    s.wash([[-10, 88], [90, 82], [210, 78], [330, 86], [450, 98], [450, 140], [-10, 140]], WASH.hillNear, 0.6, { loose: 2, knock: 0.9 })
    s.dots(Array.from({ length: 26 }, () => [s.between(10, 230), s.between(84, 90)] as Pt), 3, WASH.grassDark, 0.5)
    cover(s, 'meadow', -400, 150, { zb: 120 })
    cover(s, 'grass', 352, 740, { zb: 120 })
    cover(s, 'grass', 150, 242, { zb: 120 })
    cover(s, 'grass', 242, 272, { zb: 120 })
    cover(s, 'grass', 272, 352, { zb: 120 })
    s.wash(s.patch(272, 352, 0, 120), WASH.grassDark, 0.3, { edge: 0 })
    house(s, 520, 46, 48, { z: 92 })
    house(s, 432, 44, 48, { z: 34, long: 32 })
    earth(s, { top: 7 })
    s.seed(8)
    s.strokes(Array.from({ length: 11 }, (_, i) => { const y = 134 + i * 3; const a = 257 - (y - 122) * 1.75; const b = 257 + (y - 122) * 1.6; return [[a + s.between(8, 14), y], [b - s.between(8, 14), y + s.jit(1)]] as Pt[] }), 0.7, WASH.bark, 0.42)
    const pipe: Pt[] = [[152, 158], [354, 164], [354, 172], [152, 166]]
    if (s.flood) {
      water(s, 133, -400, 240, { zb: 120 })
      figure(s, 'cow', 0, 9, { on: [70, 93] }); figure(s, 'grazing', 0, 9, { on: [100, 90], flip: true }); figure(s, 'cow', 0, 8, { on: [122, 92] })
      flow(s, [[34, 147], [66, 148], [102, 147]], PAPER, 2.8)
    } else {
      runoff(s, -10, 156, WASH.water, 4, false)
      figure(s, 'cow', 18, 21, { z: 52 }); figure(s, 'grazing', 128, 21, { z: 38, flip: true }); figure(s, 'cow', 62, 21, { z: 14 })
    }
    s.wash(pipe, WASH.stone, 0.45, { sharp: true, knock: 1, loose: 0.3 })
    s.wash([[152, s.flood ? 159 : 163], [354, s.flood ? 165 : 169], [354, 172], [152, 166]], WASH.water, 0.95, { sharp: true, loose: 0.3 })
    s.pen([pipe[0], pipe[1]], 1.2); s.pen([pipe[3], pipe[2]], 1.2)
    runoff(s, 353, 450, WASH.water, s.flood ? 6 : 4, false)
    fringe(s, 166, 346)
    figure(s, s.flood ? 'umbrella' : 'person', 257, 24, { z: 48 })
    if (s.flood) {
      flow(s, [[366, 171], [392, 172.5], [420, 174]], PAPER, 2.2)
      s.above('waits', 92, [104, 112]); s.below('trickle', 338, [366, 180]); s.above('homes', 360, [378, 104])
    } else {
      span(s, [242, 116], [272, 116])
      s.above('meadow', 78, s.at(70, 14, 24)); s.above('top', 264, [258, 109]); s.below('brook', 240, [246, 170])
    }
  },

  wet(s) {
    s.ground = profile('-300 108 10 134 66 158 104 163 188 165 202 172 214 175 238 175 250 171 264 165 330 164 372 158 430 132 740 100')
    s.eye = [225, 66]
    s.bend = (z) => 34 * Math.sin(z / 26) * Math.min(1, z / 30)
    sky(s); hills(s, 100, 24)
    cover(s, 'grass', -300, 66); cover(s, 'grass', 372, 740); cover(s, 'meadow', 66, 372)
    earth(s)
    // The water of the ground stands high in such a valley.
    s.wash([[-10, 202], [70, 192], [150, s.flood ? 174 : 184], [220, s.flood ? 176 : 180], [300, s.flood ? 174 : 184], [370, 192], [450, 202], [450, 204], [-10, 204]], WASH.water, 0.3, { loose: 2, edge: 0.3 })
    const g = grown(s, 'alder')
    roots(s, 172, 8 + 22 * g, 14 + 20 * g); roots(s, 286, 8 + 22 * g, 14 + 18 * g)
    water(s, s.flood ? 158 : 170, s.flood ? 40 : 190, s.flood ? 400 : 264, { zb: 150 })
    grove(s, `willow alder 176 74 44 140 32; alder willow 282 78 36 140 34; willow 112 62 40;
      willow 348 60 52; alder 92 70 90`)
    log(s, [198, s.flood ? 160 : 165], [256, s.flood ? 165 : 172], 3.4)
    plant(s, 'alder', 172, 106); plant(s, 'alder', 286, 90, { z: 2 })
    reeds(s, 184, 196, { high: 18 }); reeds(s, 262, 274, { high: 17 })
    herbs(s, 72, 158, { high: 12 }); herbs(s, 300, 368, { high: 12 }); fringe(s, -10, 72); fringe(s, 366, 450)
    if (!s.flood) figure(s, 'heron', 228, 30, { z: 5, flip: true })
    if (s.flood) {
      flow(s, [s.at(206, 4, 0, 158), s.at(160, 7, 0, 158), s.at(112, 5, 0, 158)]); flow(s, [s.at(252, 4, 0, 158), s.at(300, 7, 0, 158), s.at(348, 5, 0, 158)])
      s.above('spreads', 90, [116, 140]); if (s.age > 5) s.above('slows', 338, crown(s, 'alder', 296, 90, 2, 0.7)); else s.above('logs', 338, [258, 156])
    } else {
      s.above('trees', 110, crown(s, 'alder', 168, 106)); s.below('wood', 300, [250, 176]); s.below('bed', 160, [214, 178])
    }
  },

  hedge(s) {
    s.ground = profile('-300 62 10 106 120 134 236 159 250 162 256 180 270 182 277 162 286 153 298 147 316 147 330 158 346 169 440 174 740 180')
    s.eye = [250, 58]
    s.bend = (z) => -z * 0.35
    sky(s); hills(s, 96, 18)
    cover(s, 'grass', 344, 740); cover(s, 'road', 372, 408)
    cover(s, 'plough', -300, 250, { rows: 11 })
    cover(s, 'grass', 250, 277); cover(s, 'grass', 277, 346)
    s.seed(4)
    s.dots(Array.from({ length: 130 }, () => s.at(-60 + 11 * Math.floor(s.between(0, 27)), s.between(1, 70), 1)), 1.5, WASH.grassDark, 0.75)
    house(s, 448, 44, 50, { z: 44, long: 30 })
    earth(s, { top: 8 })
    const deep = 30 + 26 * grown(s, 'maple')
    if (s.flood) soak(s, 250, 338, 24 + deep * 0.46, 4)
    roots(s, 292, 26, deep, { n: 5 }); roots(s, 312, 30, deep, { n: 6 })
    if (s.flood) { runoff(s, -10, 252, WASH.mud, 5); water(s, 164, 246, 280, { zb: 150, color: WASH.mud, depth: 0.85 }) }
    grove(s, `thorn hazel elder maple 314 70 4 150 16; hazel maple thorn hazel 297 74 0 150 18`)
    fringe(s, 279, 370)
    figure(s, s.flood ? 'umbrella' : 'person', 364, s.flood ? 34 : 30, { z: 4, flip: true })
    if (s.flood) {
      flow(s, [[70, 112], [104, 122], [140, 131]], WASH.mud, 2.6); flow(s, [[176, 138], [206, 145], [236, 152]], WASH.mud, 2.6)
      s.below('stops', 204, [262, 176]); s.below('sinks', 344, [306, 166 + deep / 2]); s.above('clean', 352, s.at(396, 14))
    } else {
      s.above('field', 82, [96, 116]); s.below('trench', 236, [262, 187]); s.above('bank', 300, crown(s, 'hazel', 299, 74, 0, 0.9))
    }
  },

  row(s) {
    s.ground = profile('-300 124 10 145 150 158 204 163 236 165 300 168 440 177 740 192')
    s.eye = [96, 58]
    sky(s); hills(s, 100, 20)
    cover(s, 'wheat', -300, 204, { rows: 12 }); cover(s, 'wheat', 236, 740, { rows: 12 })
    cover(s, 'meadow', 204, 236)
    earth(s)
    if (s.flood) soak(s, 180, 262, 20 + 14 * grown(s, 'oak'), 3)
    roots(s, 220, 30 + 74 * grown(s, 'oak'), 18 + 24 * grown(s, 'oak'), { n: 8, w: 1.8 })
    if (s.flood) runoff(s, -10, 206, WASH.mud, 3.4)
    if (!s.flood) figure(s, 'harvester', 372, 48, { z: 34 })
    grove(s, `walnut cherry oak -50 100 30 200 34; oak cherry walnut 500 104 40 200 32; oak cherry walnut 220 108 0 240 34`)
    herbs(s, 206, 234, { high: 9 })
    if (s.flood) {
      flow(s, [[60, 140], [96, 143], [132, 147]], WASH.mud, 2.4)
      s.below('slows', 132, [206, 169]); s.below('drinks', 318, [250, 192])
    } else {
      s.above('machine', 340, s.at(372, 34, 54)); s.above('line', 104, crown(s, 'oak', 212, 100)); s.below('roots', 312, s.age > 5 ? [272, 184] : [232, 180])
    }
  },

  alley(s) {
    s.ground = profile('-300 138 10 153 200 163 374 171 384 173 394 181 404 184 414 181 424 174 440 175 740 184')
    s.eye = [214, 56]
    sky(s); hills(s, 92, 18)
    cover(s, 'grass', -300, 740)
    for (const [a, b] of [[8, 50], [80, 168], [230, 276], [338, 364]]) cover(s, 'litter', a, b)
    for (const x of [188, 206, 296, 314]) s.strokes([Array.from({ length: 6 }, (_, i) => s.at(x, 3 + i * i * 6))], 1.6, WASH.earth, 0.28)
    earth(s)
    const g = grown(s, 'walnut')
    if (s.flood) for (const [a, b] of [[74, 166], [226, 280], [330, 376]]) soak(s, a, b, 17 + 11 * g, a === 74 ? 3 : 2)
    roots(s, 92, 10 + 24 * g, 14 + 22 * g); nodules(s, 92, 9 + 18 * g, Math.round(3 + 11 * g)); roots(s, 128, 14, 22, { n: 4 }); roots(s, 242, 16, 24, { n: 4 }); roots(s, 350, 12 + 24 * g, 14 + 18 * g)
    if (s.flood) water(s, 174, 380, 428, { zb: 160 })
    else s.wash(s.patch(386, 422, 0, 160), WASH.grassDark, 0.4, { edge: 0.3 })
    if (!s.flood) figure(s, 'front', 197, 30, { z: 20 })
    if (s.age < 15 && !s.flood) figure(s, 'bale', 305, 13, { z: 26 })
    grove(s, `alder maple 18 58 4 130 16; maple alder 38 50 0 130 16; walnut 92 112 14 170 52;
      alder 92 62 0 170 52; hazel 129 42 2 150 24; currant 157 16 0 130 12;
      quince 242 42 0 150 27; cassis 267 16 0 130 12; chestnut 350 104 0 170 52;
      alder 350 62 26 170 52`)
    figure(s, s.flood ? 'umbrella' : 'picker', 222, 19, { z: 5 })
    if (s.age > 1 && !s.flood) figure(s, 'crate', 214, 6, { z: 1 })
    fringe(s, -10, 80, 3); fringe(s, 168, 230, 3); fringe(s, 276, 338, 3); reeds(s, 384, 392, { high: 12 }); reeds(s, 416, 424, { high: 12 })
    if (s.flood) {
      for (const x of [170, 282]) flow(s, [s.at(x, 3), s.at(x + 24, 2), s.at(x + 50, 3)], WASH.water, 2.4)
      s.above('slows', 214, s.at(200, 8)); s.below('sinks', 130, [116, 172 + 13 * g]); s.below('swale', 358, [402, 188])
    } else {
      span(s, [168, 176], [230, 179])
      s.below('nurse', 94, [92, 186]); s.below('lane', 264, [224, 184]); s.above(s.age > 1 ? 'storeys' : 'soon', 330, s.age > 1 ? crown(s, 'quince', 250, 42, 2, 0.85) : s.at(268, 2, 10))
    }
  },

  pond(s) {
    const fold = profile('-300 92 10 127 100 145 160 157 230 160 300 160 330 162 370 170 440 176 740 192')
    const dug = profile('-300 92 10 127 100 145 158 156 174 166 200 184 246 189 280 184 298 168 312 154 332 152 350 160 370 170 440 176 740 192')
    s.ground = fold
    s.eye = [236, 58]
    sky(s); hills(s, 94, 20)
    cover(s, 'grass', -300, 740); cover(s, 'plough', -300, 126, { rows: 11 }); cover(s, 'meadow', 372, 740)
    village(s, 398, 106, 0.6)
    // The hollow and its water, round, then the low bank that holds it on the lower side.
    const level = s.flood ? 157 : 171
    s.wash(ring(s, 158, 312, 62), WASH.grassDark, 0.7, { knock: 0.9 })
    s.ground = dug
    s.wash(s.patch(300, 352, 0, 58), WASH.grass, 0.65, { knock: 0.95 })
    plant(s, 'willow', 330, 74, { z: 66 }); plant(s, 'alder', 150, 60, { z: 70 })
    earth(s)
    if (s.flood) soak(s, 190, 292, 18, 0)
    const tint = s.flood ? mix(WASH.water, WASH.mud, 0.35) : WASH.water
    s.seed(12)
    s.wash(ring(s, s.flood ? 160 : 180, s.flood ? 308 : 296, s.flood ? 58 : 46, level), mix(tint, PAPER, 0.25), 0.85, { knock: 0.95, loose: 0.5 })
    s.strokes(Array.from({ length: 16 }, () => { const z = s.between(4, 36); const [x, y] = s.at(s.between(196, 270), z, 0, level); return [[x, y], [x + 5, y - 0.7], [x + 11, y]] as Pt[] }), 0.7, PAPER, 0.85)
    water(s, level, 150, 312, { color: tint })
    if (s.flood) {
      s.wash([[184, 175], [200, 178], [246, 183], [282, 178], [294, 172], [280, 185], [246, 189], [200, 185]], WASH.mud, 0.9)
      runoff(s, -10, 168, WASH.mud, 5)
    }
    reeds(s, 206, 236, { z: s.flood ? 52 : 44, high: 24 }); reeds(s, 160, 178, { high: 26 }); reeds(s, 292, 303, { high: 22 })
    fringe(s, 306, 440)
    figure(s, 'cow', 402, 20, { z: 14, flip: true })
    if (s.flood) {
      flow(s, [[52, 128], [84, 134], [118, 141]], WASH.mud, 2.6)
      s.above('full', 212, s.at(236, 26, 0, 157)); s.below('settles', 206, [240, 187]); s.below('clean', 366, [376, 176])
    } else {
      birds(s, [[262, 74], [282, 66]]); dragonfly(s, [204, 128]); dragonfly(s, [268, 118])
      s.below('size', 214, [238, 182]); s.above('reeds', 116, [168, 136]); s.below('bank', 366, [334, 158])
    }
  },

  way(s) {
    s.ground = profile('-300 74 10 130 104 154 158 166 220 171 282 166 336 154 430 130 740 74')
    s.eye = [220, 44]
    s.bend = (z) => 46 * Math.sin(z / 42)
    sky(s); hills(s, 82, 14)
    cover(s, 'plough', -300, 152, { rows: 12 }); cover(s, 'plough', 288, 740, { rows: 12 })
    cover(s, 'meadow', 152, 288)
    earth(s)
    if (s.flood) {
      soak(s, 160, 280, 22, 4)
      water(s, 166.5, 140, 300, { zb: 160, depth: 0.7 })
      tuftsThrough(s, 166, 276)
      runoff(s, -10, 158, WASH.mud, 2.6); runoff(s, 284, 450, WASH.mud, 2.6)
      for (const x of [196, 240]) flow(s, [s.at(x, 74), s.at(x, 48), s.at(x, 26), s.at(x, 14)], WASH.water, 2)
      s.above('glides', 220, s.at(222, 96)); s.below('holds', 220, [220, 180])
    } else {
      figure(s, 'tractor', 20, 32, { z: 40 })
      figure(s, 'person', 206, 27, { z: 20 })
      s.above('ploughed', 356, s.at(400, 34)); s.below('grass', 220, [224, 176])
    }
    roots(s, 190, 12, 12, { n: 5, w: 0.8 }); roots(s, 222, 12, 13, { n: 5, w: 0.8 }); roots(s, 252, 12, 12, { n: 5, w: 0.8 })
    herbs(s, 158, 282, { high: s.flood ? 6 : 9, step: 5 })
  },

  link(s) {
    s.ground = profile('-300 160 10 161 120 165 220 168 330 165 430 161 740 160')
    s.eye = [220, 66]
    sky(s); hills(s, 100, 20)
    cover(s, 'wheat', -300, 740, { za: 44, rows: 14 }); cover(s, 'meadow', -300, 740, { zb: 44 })
    earth(s)
    if (s.flood) soak(s, 92, 348, 16 + 12 * grown(s, 'maple'), 6)
    roots(s, 40, 40, 38); roots(s, 400, 40, 38); for (const x of [140, 196, 252, 308]) roots(s, x, 8 + 18 * grown(s, 'maple'), 10 + 22 * grown(s, 'maple'), { n: 5, w: 1.1 })
    grove(s, `! oak -36 104 4; ! chestnut 4 91 21; ! cherry 48 100 38; ! oak 20 87 5; ! chestnut 66 96 22; ! chestnut 474 104 4; ! oak 436 91 21; ! cherry 392 100 38; ! chestnut 420 87 5; ! oak 372 96 22;
      hazel 98 38 18; maple 123 72 29; thorn 148 38 22; cherry 173 72 33; elder 198 38 26; hazel 223 38 19; oak 248 72 30; thorn 273 38 23; maple 298 72 34; hazel 323 38 27; elder 348 38 20`)
    const early = s.age === 1
    s.seed(2)
    s.dots(Array.from({ length: 26 }, (_, i) => { const x = 74 + i * 11.6; return [x, s.at(x, 7)[1] + (i % 2 ? 1.5 : -1.2) + Math.sin(i / 4) * 1.5] as Pt }), 1.25, WASH.bark, 0.7)
    figure(s, 'deer', s.flood ? 326 : early ? 84 : 222, 36, { z: 3, flip: s.flood }); figure(s, 'hedgehog', 158, 12, { z: 1 })
    figure(s, 'robin', 292, 11, { z: 0, flip: true })
    fringe(s, -10, 450, 3.5)
    if (s.flood) { s.below('shelter', 338, [326, 172]); s.below('sinks', 148, [176, 178 + 11 * grown(s, 'maple')]) }
    else { birds(s, [[176, 62], [196, 55]]); s.above('one', 60, [50, 60]); s.below('path', 220, [206, 170]); s.above('other', 368, [382, 60]) }
  },

  edge(s) {
    s.ground = profile('-300 148 10 155 220 164 330 168 440 173 740 182')
    s.eye = [240, 60]
    sky(s); hills(s, 98, 20)
    cover(s, 'wheat', 316, 740, { rows: 12 }); cover(s, 'litter', -300, 130); cover(s, 'meadow', 130, 316)
    earth(s)
    if (s.flood) soak(s, 40, 316, 20 + 10 * grown(s, 'maple'), 6)
    roots(s, 40, 44, 42); roots(s, 124, 10 + 20 * grown(s, 'maple'), 12 + 22 * grown(s, 'maple')); roots(s, 194, 18, 26, { n: 5 }); roots(s, 232, 16, 22, { n: 5 })
    grove(s, `! oak chestnut cherry -8 116 8 130 28; ! chestnut oak 48 112 0 130 30; cherry maple 118 74 4 130 28;
      maple alder 150 56 14 130 28; thorn hazel elder 194 40 0 130 20; elder thorn hazel 230 28 6 130 20`)
    herbs(s, 236, 314, { z: 10, high: 16 }); herbs(s, 246, 314, { high: 14, step: 3 })
    figure(s, s.flood ? 'umbrella' : 'picker', 268, 27, { z: 6, flip: true })
    fringe(s, 150, 246)
    if (s.flood) { s.above('leaves', 190, [112, 84]); s.below('drinks', 220, [196, 179 + 11 * grown(s, 'maple')]) }
    else {
      butterfly(s, [292, 136]); butterfly(s, [278, 126]); birds(s, [[210, 70], [228, 62]])
      s.below('trees', 64, [44, 158]); s.above('shrubs', 208, crown(s, 'thorn', 198, 40)); s.above('herbs', 344, [300, 148])
    }
  },

  orchard(s) {
    s.ground = profile('-300 150 10 159 220 167 440 172 740 178')
    s.eye = [224, 60]
    sky(s); hills(s, 98, 20); village(s, 318, 112, 0.75)
    cover(s, 'meadow', -300, 740)
    earth(s)
    const g = grown(s, 'apple')
    if (s.flood) for (const x of [70, 220, 370]) soak(s, x - 24 - 24 * g, x + 24 + 24 * g, 17 + 14 * g, 3)
    for (const x of [70, 220, 370]) roots(s, x, 12 + 44 * g, 14 + 26 * g, { n: 7 })
    grove(s, `apple -80 98 56; apple 70 98 0 56 56; cherry 220 98 56; pear 220 98 0; apple 370 98 0 56 56; pear 520 98 56;
      pear -80 98 120; apple 70 98 120; cherry 220 98 120; apple 370 98 120; pear 520 98 120`)
    if (s.age > 5 && !s.flood) {
      s.pen([[96, 163], [80, 104]], 1.4, WASH.bark); s.pen([[104, 163], [86, 103]], 1.4, WASH.bark)
      s.strokes(Array.from({ length: 8 }, (_, i) => [[95 - i * 2, 156 - i * 7], [102 - i * 2.1, 156 - i * 7]] as Pt[]), 1, WASH.bark, 0.9)
      figure(s, 'crate', 122, 8, { z: 3 })
    }
    const flock: [number, number, boolean][] = s.flood ? [[196, 8, false], [212, 16, true], [238, 6, true], [352, 10, false], [386, 7, true]] : [[150, 10, false], [178, 30, true], [282, 6, true], [306, 24, false], [420, 14, true]]
    for (const [x, z, flip] of [...flock].sort((a, b) => b[1] - a[1])) figure(s, 'sheep', x, 16, { z, flip })
    figure(s, s.flood ? 'umbrella' : 'picker', 116, 29, { z: 2, flip: true })
    herbs(s, -6, 446, { high: 5, step: 7 }); fringe(s, -10, 450, 3.5)
    if (s.flood) { s.below('drinks', 170, [206, 180 + 12 * g]); s.below('stays', 330, [306, 172]) }
    else { s.above('fruit', 138, crown(s, 'pear', 214, 98)); s.below('sheep', 310, [288, 170]); s.above('years', 346, crown(s, 'apple', 368, 98, 0, 0.9)) }
  },

  forest(s) {
    s.ground = profile('-300 20 10 82 120 111 230 138 340 164 430 181 740 214')
    s.eye = [300, 40]
    sky(s); hills(s, 90, 18)
    cover(s, s.age === 1 ? 'meadow' : 'litter', -300, 740)
    earth(s, { top: 7 + 7 * grown(s, 'walnut'), stones: 1.4 })
    const g = grown(s, 'walnut')
    if (s.flood) for (const [a, b] of [[24, 96], [116, 214], [236, 316], [336, 424]]) soak(s, a, b, 18 + 18 * g, 2)
    roots(s, 96, 14 + 30 * g, 16 + 40 * g); roots(s, 208, 14 + 34 * g, 16 + 38 * g); roots(s, 338, 14 + 34 * g, 14 + 26 * g); roots(s, 46, 16, 28, { n: 5 }); roots(s, 150, 16, 28, { n: 5 }); roots(s, 268, 16, 26, { n: 5 })
    grove(s, `chestnut walnut 96 76 0 130 42; walnut chestnut 208 100 0 130 42; chestnut walnut 338 112 0 130 42;
      hazel 46 42 4 110 26; hazel 152 42 3 110 26; hazel 270 42 4 110 26;
      elder hazel 396 40 2 110 26; cassis currant 72 14 1 90 15; currant cassis 126 14 1 90 15;
      cassis currant 238 14 0 90 15; currant cassis 366 14 0 90 15; cassis 422 14 0 90 15`)
    herbs(s, -6, 446, { high: 7, step: 5 })
    figure(s, s.flood ? 'umbrella' : 'picker', 304, 27, { z: 4, flip: true }); if (!s.flood && s.age > 1) figure(s, 'crate', 292, 8, { z: 1 })
    if (s.flood) { s.below(s.age === 1 ? 'grass' : 'mulch', 112, [160, 128]); s.below('stays', 330, [286, 158]) }
    else { s.above('nuts', 78, crown(s, 'chestnut', 86, 76, 0, 0.7)); s.above('low', 300, crown(s, 'hazel', 272, 42, 4)); s.below('never', 128, [150, 136]) }
  },

  garden(s) {
    const beds = [16, 96, 176, 256]
    s.ground = (x) => 166 + x * 0.008 - (x > 10 && x < 326 ? 4.5 * Math.max(0, Math.min(1, 3.4 * Math.sin((Math.PI * ((x - 16) % 80)) / 62))) : 0)
    s.eye = [214, 48]
    sky(s); hills(s, 84, 14)
    cover(s, 'grass', -300, 740)
    house(s, 24, 58, 62, { z: 130, y: 168 }); village(s, 96, 100, 0.95); house(s, 250, 56, 58, { z: 140, y: 168 })
    for (const x of beds) { s.seed(x); s.wash(s.patch(x, x + 62, 0, 96), WASH.earth, 0.6, { knock: 0.9, loose: 0.6 }); mulch(s, x, x + 62) }
    earth(s, { top: 15 })
    if (s.flood) for (const x of beds) soak(s, x + 2, x + 60, 26, 2)
    const crops: [number, (x: number, y: number, k: number) => void][] = [
      [16, (x, y, k) => { s.strokes([-2.4, -1, 0.6, 2.2].map((a) => [[x, y], [x + a * k, y - 5 * k], [x + a * 2.1 * k, y - 8 * k]]), 1, WASH.grassDark, 0.85) }],
      [96, (x, y, k) => { for (const [r, hue] of [[6, WASH.alder[1]], [4.4, WASH.hill], [2.4, WASH.willow[0]]] as const) s.wash(Array.from({ length: 7 }, (_, i) => [x + Math.cos(i * 0.9) * r * k, y - 3.6 * k + Math.sin(i * 0.9) * r * 0.72 * k] as Pt), hue, 0.8, { loose: 0.5, knock: 0.6 }) }],
      [176, (x, y, k) => { s.strokes([[[x, y + 2], [x, y - 7 * k]]], 2.6 * k, PAPER, 1); s.strokes([-3, -1.4, 1.4, 3].map((a) => [[x, y - 6 * k], [x + a * 0.8 * k, y - 11 * k], [x + a * 1.9 * k, y - 13 * k]]), 1.7 * k, WASH.alder[1], 0.85) }],
      [256, (x, y, k) => { s.strokes([[[x, y], [x + 0.6, y - 26 * k]]], 1.1 * k, WASH.bark, 0.9); for (let i = 0; i < 6; i++) s.wash([[x - 4 * k, y - (4 + i * 3.6) * k], [x, y - (7 + i * 3.6) * k], [x + 4 * k, y - (4 + i * 3.6) * k], [x, y - (2 + i * 3.6) * k]], WASH.fruit[1], 0.65, { loose: 0.8, edge: 0.4 }); s.dots([[x - 2 * k, y - 9 * k], [x + 2 * k, y - 14 * k], [x - 1 * k, y - 18 * k]], 1.5 * k, WASH.red) }],
    ]
    const figures: [number, () => void][] = [[34, () => { if (!s.flood) figure(s, 'digger', 92, 27, { z: 34 }) }], [20, () => figure(s, s.flood ? 'umbrella' : 'picker', 250, 28, { z: 20 })]]
    for (const z of [80, 62, 46, 32, 20, 9, 0]) {
      for (const [at, draw] of figures) if (at > z && at <= z + 14) draw()
      crops.forEach(([bx, crop], c) => { for (let i = 0; i < (c === 3 ? 4 : 5); i++) { s.seed(bx + i * 7 + z); const [x, y] = s.at(bx + 8 + i * (c === 3 ? 15.5 : 11.6), z); crop(x, y, s.scale(z)) } })
    }
    // What the cut shows: the carrots.
    for (let i = 0; i < 5; i++) { const x = 24 + i * 11.6; const y = s.ground(x); s.wash([[x - 2.2, y + 0.5], [x + 2.2, y + 0.5], [x + 1.2, y + 7], [x, y + 13], [x - 1.2, y + 7]], WASH.mango, 1, { loose: 0.3, knock: 1 }); s.strokes([[[x - 1.6, y + 3], [x, y + 3.4]], [[x + 0.2, y + 6], [x + 1.2, y + 6]]], 0.5, INK, 0.5) }
    for (const x of [112, 135, 192, 215, 238, 270, 302]) roots(s, x, 9, 16, { n: 4, w: 0.8 })
    grove(s, `currant cassis 356 24 0 100 14; hazel elder thorn 396 46 4 110 20; pear 432 74 12 110 40`)
    roots(s, 356, 14, 20, { n: 4, w: 1 }); roots(s, 398, 20, 26, { n: 5 })
    if (s.flood) { s.below('covered', 122, [146, 178]); s.above('hedge', 344, crown(s, 'hazel', 394, 46, 4)) }
    else { s.above('near', 96, [96, 66]); s.above('berries', 346, crown(s, 'currant', 358, 24)); s.below('beds', 150, [126, 178]) }
  },

  town(s) {
    s.ground = profile('-300 166 10 166 152 167 160 169 172 180 190 183 206 180 218 169 226 167 440 168 740 170')
    s.eye = [232, 74]
    sky(s); hills(s, 100, 18)
    cover(s, 'grass', -300, 740); cover(s, 'road', 228, 286); cover(s, 'grass', 152, 226)
    // The yard: stones with grass between them.
    s.wash(s.patch(318, 740, 0, 120), WASH.road, 0.4, { knock: 0.9 })
    s.strokes(Array.from({ length: 16 }, (_, i) => Array.from({ length: 6 }, (_, k) => s.at(322 + i * 14, k * k * 4))), 1.6, WASH.grassDark, 0.55)
    s.strokes([4, 12, 24, 40, 62, 92].map((z) => [s.at(318, z), s.at(560, z)]), 1.5, WASH.grassDark, 0.5)
    house(s, 420, 62, 70, { z: 66 }); house(s, 150, 58, 66, { z: 92, long: 30 })
    earth(s)
    const g = grown(s, 'maple')
    if (s.flood) { soak(s, 156, 222, 24, 3); soak(s, 286, 318, 18 + 14 * g, 2); soak(s, 326, 436, 26, 4) }
    roots(s, 302, 8 + 26 * g, 14 + 20 * g); roots(s, 176, 9, 14, { n: 4, w: 0.8 }); roots(s, 204, 9, 14, { n: 4, w: 0.8 })
    s.seed(18)
    s.wash(ring(s, 152, 226, 54), WASH.grassDark, 0.62, { knock: 0.9 })
    if (s.flood) { s.wash(ring(s, 160, 218, 44, 172), mix(WASH.water, PAPER, 0.25), 0.85, { knock: 0.95 }); water(s, 172, 150, 230) }
    reeds(s, 170, 206, { z: s.flood ? 50 : 34, high: 18, cattails: false })
    frontHouse(s)
    grove(s, `cherry 302 88 52 160 50; maple 302 100 0`)
    s.pen([[286, 168], [286, 173], [318, 173], [318, 168]], 1.4)
    reeds(s, 160, 176, { high: 16, cattails: false }); reeds(s, 206, 219, { high: 15, cattails: false }); herbs(s, 172, 210, { high: 13, step: 3 })
    figure(s, s.flood ? 'umbrella' : 'person', 256, 30, { z: 14 }); if (!s.flood) figure(s, 'person', 372, 20, { z: 10, flip: true })
    if (s.flood) { s.above('fills', 200, [142, 124]); s.below('keeps', 176, [192, 186]); s.below('drinks', 364, [370, 188]) }
    else { s.above('tank', 190, [142, 122]); s.below('hollow', 176, [190, 186]); s.below('yard', 368, [374, 172]) }
  },

  soils(s) {
    s.ground = (x) => (x < 220 ? 122 + x * 0.045 : 119 + (x - 220) * 0.045)
    s.eye = [220, 48]
    sky(s); hills(s, 84, 14)
    cover(s, 'plough', -300, 213, { rows: 15 }); cover(s, 'meadow', 227, 740)
    const seam: Pt[] = [s.at(213, 170), s.at(227, 170), [227, s.ground(227)], [227, 240], [213, 240], [213, s.ground(213)]]
    const g = { 1: 0.3, 5: 0.75, 15: 0.95, 30: 1 }[s.age]
    earth(s, { xa: -10, xb: 213, top: 11, color: mix(WASH.earth, WASH.road, 0.45), stones: 1 })
    earth(s, { xa: 227, xb: 450, top: 12 + 24 * g, color: mix(WASH.earth, WASH.bark, 0.35 * g), stones: 0.7 })
    s.put({ d: hard(seam), fill: PAPER, o: 1 })
    s.seed(6)
    // Bare and packed: cracks above, and the plates pressed by the machines.
    s.strokes(Array.from({ length: 11 }, (_, i) => { const x = 16 + i * 18 + s.jit(4); const y = s.ground(x); return [[x, y], [x + s.jit(3), y + 6], [x + s.jit(4), y + s.between(10, 16)]] as Pt[] }), 1, INK, 0.6)
    s.strokes(Array.from({ length: 34 }, () => { const x = s.between(12, 184); const y = s.ground(x) + s.between(14, 30); const l = s.between(10, 24); return [[x, y], [x + l / 2, y + s.jit(0.8)], [x + l, y + 0.6]] as Pt[] }), 1, WASH.bark, 0.55)
    for (const x of [40, 96, 150, 196]) { roots(s, x, 9, 12, { n: 4, w: 0.8 }); s.strokes([-3, 0, 3].map((a) => [[x, s.ground(x)], [x + a, s.ground(x) - 7], [x + a * 2, s.ground(x) - 11]]), 1, WASH.straw, 1); s.strokes([-3, 0, 3].map((a) => [[x, s.ground(x)], [x + a, s.ground(x) - 7], [x + a * 2, s.ground(x) - 11]]), 0.6, WASH.mud, 0.9) }
    if (s.flood) soak(s, 232, 440, 40 + 32 * g, 6)
    for (let i = 0; i < 9; i++) roots(s, 242 + i * 22, 13, 22 + 46 * g * (0.7 + 0.3 * Math.sin(i * 2.2)), { n: 5, w: 1 })
    worms(s, Math.round(2 + 6 * g), 238, 428, g)
    herbs(s, 230, 446, { z: 9, high: 24, step: 4 }); herbs(s, 230, 446, { high: 20, step: 3.4 }); fringe(s, 228, 448, 10)
    figure(s, 'spade', 414, 58, { up: -16 })
    if (s.flood) {
      runoff(s, -10, 214, WASH.mud, 8)
      flow(s, [[34, 113], [70, 115], [106, 116]], PAPER, 2.2); flow(s, [[122, 117], [158, 119], [194, 120]], PAPER, 2.2)
      s.above('runs', 104, [116, 108]); s.above('enters', 334, [334, 88]); s.below('dry_below', 104, [104, 168])
    } else { s.above('bare', 104, [112, 118]); s.above('covered', 326, [330, 92]); s.below('worms', 326, [312, 146 + 30 * g]) }
  },
}

/** The shore of a small water, round, from one x to the other and so far back; on the ground, or at a level. */
const ring = (s: Sheet, xa: number, xb: number, deep: number, y?: number): Pt[] => {
  const w = xb - xa
  return [[0, 0], [0.04, 0.5], [0.18, 0.86], [0.5, 1], [0.82, 0.88], [0.96, 0.5], [1, 0]].map(([u, v]) => s.at(xa + u * w, v * deep, 0, y ?? s.ground(xa + u * w)))
}

/** A measure between two marks. */
function span(s: Sheet, a: Pt, b: Pt) {
  s.pen([a, b], 1.4)
  for (const [x, y] of [a, b]) s.strokes([[[x, y - 4], [x, y + 4]]], 1.3, INK, 0.9)
}

/** The small galls on an alder's roots, where it takes nitrogen from the air for its neighbours. */
function nodules(s: Sheet, x: number, wide: number, n: number) {
  s.seed(x)
  s.dots(Array.from({ length: n }, () => { const at = x + s.jit(wide); return [at, s.ground(at) + 5 + s.r() * wide * 0.6] as Pt }), 1.6, WASH.mango, 0.95)
}

/** A fallen trunk, its rings at the near end. */
function log(s: Sheet, a: Pt, b: Pt, r: number) {
  s.seed(a[0] + b[0])
  s.wash([[a[0], a[1] - r * 0.7], [b[0], b[1] - r], [b[0], b[1] + r], [a[0], a[1] + r * 0.7]], WASH.bark, 0.7, { sharp: true, knock: 1, loose: 0.4 })
  s.pen([[a[0], a[1] - r * 0.7], [b[0], b[1] - r]], 1); s.pen([[a[0], a[1] + r * 0.7], [b[0], b[1] + r]], 1)
  s.pen([[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - r], [(a[0] + b[0]) / 2 - 7, (a[1] + b[1]) / 2 - r - 10]], 2.2, WASH.bark)
  s.wash([[b[0] - 2.4, b[1]], [b[0], b[1] - r], [b[0] + 2.4, b[1]], [b[0], b[1] + r]], WASH.straw, 0.9, { knock: 1, loose: 0.2, edge: 1 })
}

function dragonfly(s: Sheet, [x, y]: Pt) {
  s.strokes([[[x - 5, y + 1], [x + 4, y - 0.6]]], 1.3, WASH.water, 1)
  s.strokes([[[x + 1, y], [x - 2, y - 5]], [[x + 2, y], [x + 4, y - 5]], [[x + 1, y], [x - 1, y + 4]], [[x + 2, y], [x + 5, y + 3]]], 0.8, INK, 0.7)
}

function butterfly(s: Sheet, [x, y]: Pt) {
  s.dots([[x - 2, y - 1.4], [x + 2, y - 1.8], [x - 1.4, y + 1], [x + 1.6, y + 0.8]], 1.8, WASH.mango, 0.95)
  s.strokes([[[x, y - 2.4], [x + 0.3, y + 2.4]]], 0.9, INK, 0.9)
}

/** The grass that still shows through a thin sheet of water, all leaning with it. */
function tuftsThrough(s: Sheet, xa: number, xb: number) {
  s.seed(xa)
  s.strokes(Array.from({ length: 90 }, () => { const z = 70 * s.r() ** 1.4; const [x, y] = s.at(s.between(xa, xb), z); return [[x, y - 1], [x + 1, y - 3.5 * s.scale(z)], [x + s.jit(2), y - 3 * s.scale(z) + 2]] as Pt[] }), 0.8, WASH.grassDark, 0.7)
}

function mulch(s: Sheet, xa: number, xb: number) {
  s.strokes(Array.from({ length: 70 }, () => { const z = 90 * s.r() ** 1.3; const [x, y] = s.at(s.between(xa + 2, xb - 6), z); return [[x, y], [x + 5 * s.scale(z), y + s.jit(1.4)]] as Pt[] }), 1, WASH.straw, 0.9)
}

function worms(s: Sheet, n: number, xa: number, xb: number, g: number) {
  s.seed(n + xa)
  for (let i = 0; i < n; i++) {
    const [x, y] = [xa + ((xb - xa) * (i + 0.5)) / n + s.jit(7), 142 + s.between(0, 14 + 24 * g)]
    const [turn, bow] = [s.between(-0.9, 0.9), s.r() < 0.5 ? 2.4 : -2.4]
    const body = [-7, -3.5, 0, 3.5, 7].map((along, k): Pt => { const off = Math.sin(k * 1.5) * bow; return [x + along * Math.cos(turn) - off * Math.sin(turn), y + along * Math.sin(turn) + off * Math.cos(turn)] })
    s.strokes([[[x - 3, s.ground(x) + 2], [x - 9, (y + s.ground(x)) / 2], body[0]]], 2.6, WASH.bark, 0.45)
    s.strokes([body], 2.9, PAPER, 0.7); s.strokes([body], 2, WASH.worm, 1)
  }
}

/** The near house of the town, seen from the front, with its gutter and its rainwater tank cut open. */
function frontHouse(s: Sheet) {
  s.seed(77)
  const shape = (pts: Pt[], color: string, o: number, w = 1.2) => { s.wash(pts, color, o, { sharp: true, knock: 1, loose: 0.4 }); s.pen([...pts, pts[0]], w) }
  shape([[18, 166], [18, 98], [118, 98], [118, 166]], WASH.wall, 0.8)
  shape([[10, 99], [28, 56], [108, 56], [126, 99]], WASH.slate, 0.8)
  s.strokes([66, 76, 87].map((y) => [[24 - (y - 56) * 0.36, y], [112 + (y - 56) * 0.36, y]]), 0.6, INK, 0.4)
  shape([[86, 60], [86, 42], [97, 42], [97, 60]], WASH.red, 0.5)
  for (const [x, y, w, h] of [[28, 108, 16, 20], [88, 108, 16, 20], [28, 138, 16, 18], [84, 138, 18, 18], [58, 132, 16, 34], [58, 106, 16, 18]]) shape([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], h > 30 ? WASH.slate : s.flood ? WASH.sun : WASH.night, h > 30 ? 0.75 : s.flood ? 1 : 0.5, 0.9)
  const wet = s.flood ? WASH.water : WASH.stone
  s.pen([[8, 100], [126, 101], [130, 104], [130, 118]], 2.6, INK, 0.8); s.pen([[10, 100], [126, 101], [130, 104], [130, 118]], 1.6, wet, 1)
  const top = s.flood ? 128 : 152
  shape([[126, 122], [156, 122], [156, 166], [126, 166]], PAPER, 1)
  s.wash([[127, top], [155, top], [155, 165], [127, 165]], WASH.water, 0.8, { sharp: true, loose: 0.4 })
  s.strokes([[[126, 134], [156, 134]], [[126, 154], [156, 154]]], 0.9, INK, 0.55)
  if (s.flood) flow(s, [[156, 131], [165, 134], [170, 144], [172, 160]], WASH.water, 2.4)
}

/** One scene, painted for a day's weather and an age of the plants. */
export function paint(sheet: Sheet, kind: SketchKind): Sheet {
  DRAW[kind](sheet)
  rain(sheet)
  return sheet
}
