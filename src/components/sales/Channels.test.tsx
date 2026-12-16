import { render, screen, waitFor } from '@testing-library/react'
import { it, expect, vi } from 'vitest'
import { useChannels, ChannelFilter, breakdown } from './Channels'
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/axios.js', () => ({ default: { get } }))
function Panel({ id }: { id: string }) {
  const channels = useChannels(id, true)
  return channels?.enabled ? (
    <>
      <ChannelFilter value="" onChange={() => {}} />
      {breakdown(channels.day)}
    </>
  ) : (
    <span>Ventas</span>
  )
}
it('retira filtros y totales al cambiar de negocio', async () => {
  get
    .mockResolvedValueOnce({ data: { enabled: true, day: { physical: 2000, web: 1000 } } })
    .mockResolvedValueOnce({ data: { enabled: false } })
  const { rerender } = render(<Panel id="A" />)
  expect(await screen.findByRole('combobox', { name: 'Origen' })).toBeVisible()
  expect(screen.getByText(/Física.*Web/)).toBeVisible()
  rerender(<Panel id="B" />)
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
  expect(screen.queryByRole('combobox')).toBeNull()
})
