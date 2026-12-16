import { useState, useEffect } from 'react'
import api from '../../api/axios.js'

type Totals = { physical: number; web: number }
type Channels = { enabled: boolean; day?: Totals; month?: Totals }
export function useChannels(id: string | undefined, totals = false) {
  const [state, set] = useState<{ id: string; data: Channels }>()
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    api
      .get<Channels>('/store-connection/channels', {
        signal: controller.signal,
        params: totals ? { totals: 1 } : {},
      })
      .then(({ data }) => {
        if (!controller.signal.aborted) set({ id, data })
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ id, data: { enabled: false } })
      })
    return () => controller.abort()
  }, [id, totals])
  return state && state.id === id ? state.data : undefined
}
export function breakdown(t?: Totals) {
  if (!t) return
  return (
    'Física $' + t.physical.toLocaleString('es-CL') + ' · Web $' + t.web.toLocaleString('es-CL')
  )
}
export function ChannelFilter({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="flex items-center gap-3 text-sm font-semibold text-slate-700">
      Origen
      <select
        className="rounded-lg border border-slate-300 bg-white p-2 text-slate-900"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Todos los canales</option>
        <option value="PHYSICAL">Tienda física</option>
        <option value="WEB">Tienda online</option>
      </select>
    </label>
  )
}
