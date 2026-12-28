// What to do next while an element is drawn, or its shape changed, on the
// 3D terrain: the shape to choose, the hint, the measures as they grow, and
// the way to step back, finish or give up.

import clsx from 'clsx'
import { Check, Hand, Loader2, Minus, RotateCw, Spline, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { IconButton } from '@/components/ui/IconButton'
import { formatArea, formatLength, t, translations } from '@/lib/i18n'
import type { ShapeState } from '@/relief/controller'
import type { WaterSketch } from '@/relief/waterTool'
import type { ElementForm, ElementSpec } from '@/types/drawing'
import type { MeasureMode } from './MeasureCard'

/** The drawing under way. `follow`: along the contour, null when the element does not ask for it. */
export type Trace = {
  spec: ElementSpec | null
  /** The name of what is drawn or moved. */
  name: string
  planned: boolean
  form: ElementForm | null
  follow: boolean | null
  /** The side it faces, degrees from north; null for what has no front. */
  heading: number | null
  /** « Mesurer »: nothing is placed, its own card shows (MeasureCard). */
  measure?: MeasureMode
  state: ShapeState | null
  contour: WaterSketch | null
}

const SIDES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const

export function TraceCard({ trace, touch, saving, onForm, onFollow, onTurn, onBack, onRemovePoint, onFinish, onCancel }: {
  trace: Trace
  touch: boolean
  saving: boolean
  onForm: (form: ElementForm) => void
  onFollow: (follow: boolean) => void
  onTurn: () => void
  onBack: () => void
  onRemovePoint: () => void
  onFinish: () => void
  onCancel: () => void
}) {
  const { spec, state, contour, form, follow } = trace
  const editing = state?.mode === 'edit'
  const forms = !editing ? spec?.forms : null
  return (
    <div
      className={clsx(
        'absolute z-30 max-h-[50dvh] space-y-3 overflow-y-auto rounded-2xl border border-loam-200 bg-white/95 p-3 text-sm text-loam-600 shadow-lg backdrop-blur',
        'inset-x-3 top-3 sm:inset-x-auto sm:left-1/2 sm:top-3 sm:w-[28rem] sm:-translate-x-1/2',
      )}
      aria-live="polite"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-loam-900">
            {t(editing ? (state.whole ? 'relief.elements.moving' : 'relief.elements.reshaping') : trace.planned ? 'relief.elements.drawing_planned' : 'relief.elements.drawing', { name: trace.name })}
          </p>
          <p className="mt-0.5">{hint(trace, touch)}</p>
        </div>
        <IconButton size="sm" label={t('relief.elements.cancel')} onClick={onCancel}><X /></IconButton>
      </div>

      {spec && forms && (
        <div role="group" aria-label={t('drawing.forms.label')} className="flex flex-wrap gap-1.5">
          {forms.map((one) => (
            <Button key={one.key} size="sm" variant={one.key === form?.key ? 'primary' : 'secondary'} aria-pressed={one.key === form?.key} onClick={() => onForm(one)}>
              {t(`drawing.forms.${spec.kind}.${one.key}`)}
            </Button>
          ))}
        </div>
      )}

      <Measures state={state} contour={contour} />

      <div className="flex flex-wrap items-center gap-2">
        {follow != null && !editing && (
          <Button size="sm" variant="secondary" onClick={() => onFollow(!follow)}>
            {follow ? <Hand className="h-4 w-4" aria-hidden /> : <Spline className="h-4 w-4" aria-hidden />}
            {t(follow ? 'relief.contour.freehand' : 'relief.contour.follow')}
          </Button>
        )}
        {trace.heading != null && (
          <>
            <Button size="sm" variant="secondary" onClick={onTurn}><RotateCw className="h-4 w-4" aria-hidden />{t('relief.elements.turn')}</Button>
            <span>{t('relief.elements.turned', { side: t(`relief.page.compass.towards.${SIDES[Math.round(trace.heading / 45) % 8]}`) })}</span>
          </>
        )}
        {(state?.canUndo || contour?.anchor) && (
          <Button size="sm" variant="secondary" onClick={onBack}>
            <Undo2 className="h-4 w-4" aria-hidden />{t(editing ? 'relief.elements.back_change' : 'relief.elements.back_point')}
          </Button>
        )}
        {state?.canRemove && (
          <Button size="sm" variant="secondary" onClick={onRemovePoint}>
            <Minus className="h-4 w-4" aria-hidden />{t('relief.elements.remove_point')}
          </Button>
        )}
        {state && (editing || state.shape !== 'point') && (
          <Button size="sm" variant="primary" disabled={!state.canFinish || saving} onClick={onFinish}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
            {t(editing ? 'relief.elements.save_shape' : 'relief.elements.finish')}
          </Button>
        )}
      </div>
    </div>
  )
}

function hint({ spec, state, contour, form, follow }: Trace, touch: boolean): string {
  if (follow) return t(contour?.anchor ? 'relief.elements.hint.contour_end' : 'relief.elements.hint.contour_start')
  if (!state) return ''
  if (state.mode === 'edit') {
    return t(state.whole ? (touch ? 'relief.elements.hint.move_touch' : 'relief.elements.hint.move') : 'relief.elements.hint.reshape')
  }
  const own = spec && (form ? t(`drawing.forms.${spec.kind}.${form.key}_hint`) : translations('drawing.toolbar.kind_hints')[spec.kind])
  const step = state.shape === 'point' ? t('relief.elements.hint.point')
    : state.shape === 'linestring' ? t(state.canFinish ? 'relief.elements.hint.line_end' : 'relief.elements.hint.line')
      : t(state.canFinish ? 'relief.elements.hint.polygon_end' : 'relief.elements.hint.polygon')
  return [step, own].filter(Boolean).join(' ')
}

function Measures({ state, contour }: { state: ShapeState | null; contour: WaterSketch | null }) {
  if (contour?.flat) return <p className="text-humus-700">{t('relief.water_tool.flat')}</p>
  const length = state?.lengthM ?? contour?.lengthM ?? null
  const measure = state?.areaM2 != null ? formatArea(state.areaM2) : length ? formatLength(length) : null
  return measure ? <p className="font-medium tabular-nums text-loam-900">{measure}</p> : null
}
