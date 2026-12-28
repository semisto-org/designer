// Which project the 3D shows, under « Aujourd'hui | Le projet »: the same
// variants, and the same choice, as on the map.
import { GitBranchPlus, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Field'
import { IconButton } from '@/components/ui/IconButton'
import { t } from '@/lib/i18n'
import { showVariant, useShownVariant, useVariants } from '@/map/variants/store'

export function VariantRow({ canEdit, onManage }: { canEdit: boolean; onManage: () => void }) {
  const variants = useVariants((s) => s.variants)
  const shown = useShownVariant()
  if (!shown) {
    if (!canEdit) return null
    return (
      <Button size="sm" variant="ghost" className="-ml-2" onClick={onManage}>
        <GitBranchPlus className="h-4 w-4" aria-hidden />{t('variants.start')}
      </Button>
    )
  }
  return (
    <div className="flex items-center gap-1" title={t('variants.picker_hint')}>
      <Select className="min-w-0 flex-1" aria-label={t('variants.picker_label')} value={shown.id} onChange={(e) => showVariant(Number(e.target.value))}>
        {variants.map((v) => <option key={v.id} value={v.id}>{v.retained ? t('variants.option_retained', { name: v.name }) : v.name}</option>)}
      </Select>
      <IconButton label={t('variants.open_panel')} onClick={onManage}><SlidersHorizontal /></IconButton>
    </div>
  )
}
