// The app's icons: Lucide (the website's set), one stroke for all, hidden
// from screen readers (the button around an icon carries the label).
import {
  Bold, Italic, List, ListOrdered, Quote, Strikethrough, Type,
  Apple, Aperture, Car, Clock, Minus, Plus, Bandage, Bug, Flower2, Scissors, Wrench, BookOpen, Camera, Check, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleQuestionMark, CloudOff, CloudRainWind, CloudUpload, CornerDownRight, Droplet, Droplets,
  Eye, EyeOff, Fence, FileText, Leaf, Snowflake, Sun, SunSnow, Flag, Footprints, Heart, HeartPulse, Hourglass, Images, Info, Layers, Layers2, LocateFixed, MapPin, MapPinCheck, Mic, Navigation2, NotebookPen, PenLine, PawPrint, Pause, Play, Route, Ruler, ScanSearch, Shovel, Sprout,
  SkipForward, Tag, Trash2, CircleOff, Crosshair, Square, ChevronDown, MessagesSquare, SendHorizontal, User, SquareCheck, TreeDeciduous, TriangleAlert, Undo2, Waves, Wind, X, type LucideIcon,
} from 'lucide-react-native'
import { colors } from './theme'

const ICONS = {
  back: ChevronLeft, next: ChevronRight, close: X, check: Check, undo: Undo2,
  photo: Camera, plant: Sprout, point: MapPin, measure: Ruler, identify: ScanSearch, trace: Footprints,
  display: Layers, follow: LocateFixed,
  // The map's discussion.
  chat: MessagesSquare, hide: ChevronDown, send: SendHorizontal, person: User, reply: CornerDownRight, format: Type, bold: Bold, italic: Italic, strike: Strikethrough, bullets: List, numbers: ListOrdered, quote: Quote,
  note: NotebookPen, storm: CloudRainWind, planted: Shovel, followUp: HeartPulse, sheet: BookOpen,
  flowering: Flower2, pruning: Scissors, damage: Bandage, disease: Bug, intervention: Wrench, harvest: Apple,
  flows: Waves, pools: Droplet, seeps: Droplets,
  synced: CircleCheck, sending: CloudUpload, offline: CloudOff,
  info: Info, warning: TriangleAlert, error: CircleAlert,
  visit: Flag, time: Clock, minus: Minus, plus: Plus, car: Car, ticked: SquareCheck, unticked: Square, sound: Mic, walk: Route, pause: Pause, play: Play, trash: Trash2,
  heading: Navigation2, arrived: MapPinCheck, skip: SkipForward,
  // The planting rounds: the label read again, the plant moved where it stands, a plant that did not take.
  label: Tag, here: Crosshair, dead: CircleOff,
  document: FileText, retake: Images, ghost: Eye, ghostOff: EyeOff, shutter: Aperture, sketch: PenLine,
  // The themes of a site visit's notes (lib/visit-core.ts).
  wish: Heart, water: Droplets, soil: Layers2, tree: TreeDeciduous, fauna: PawPrint, climate: Wind,
  neighbours: Fence, history: Hourglass, question: CircleQuestionMark, other: NotebookPen,
  // « Le carnet des saisons » (lib/season.ts) and its groups of signs.
  season: SunSnow, cold: Snowflake, sun_wind: Sun, plants: Leaf,
} satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 24, color = colors.loam800, strokeWidth = 1.75 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const Glyph = ICONS[name]
  return <Glyph size={size} color={color} strokeWidth={strokeWidth} absoluteStrokeWidth accessible={false} importantForAccessibility="no" />
}
