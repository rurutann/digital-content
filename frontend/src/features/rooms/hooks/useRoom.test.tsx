import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { joinRoom } = vi.hoisted(() => ({ joinRoom: vi.fn() }))
// The frontend and root each have a React install. Share the root instance used by Testing Library.
vi.mock('react', async () => vi.importActual('../../../../../node_modules/react/index.js'))
vi.mock('../api', () => ({ joinRoom }))

import { ApiError } from '../types'
import { useRoom } from './useRoom'

const ROOM_ID = '3f9a2c1e-7b4d-4e8a-9c1f-2b3d4e5f6a7b'
const EXPIRES_AT = '2026-11-21T04:00:00.000Z'

describe('useRoom', () => {
  beforeEach(() => {
    joinRoom.mockReset()
  })

  it('starts loading and becomes ready after joining', async () => {
    joinRoom.mockResolvedValue({ room_id: ROOM_ID, expires_at: EXPIRES_AT })
    const { result } = renderHook(() => useRoom(ROOM_ID))

    expect(result.current.status).toBe('loading')
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(result.current).toMatchObject({ room: { room_id: ROOM_ID, expires_at: EXPIRES_AT } })
    expect(joinRoom).toHaveBeenCalledWith(ROOM_ID)
  })

  it('returns not_found for ROOM_NOT_FOUND', async () => {
    joinRoom.mockRejectedValue(new ApiError('ROOM_NOT_FOUND', 'ルームが見つかりません'))
    const { result } = renderHook(() => useRoom(ROOM_ID))
    await waitFor(() => expect(result.current.status).toBe('not_found'))
  })

  it('returns expired for ROOM_EXPIRED', async () => {
    joinRoom.mockRejectedValue(new ApiError('ROOM_EXPIRED', 'このルームは期限切れです'))
    const { result } = renderHook(() => useRoom(ROOM_ID))
    await waitFor(() => expect(result.current.status).toBe('expired'))
  })

  it('returns not_found without calling the API when roomId is missing', async () => {
    const { result } = renderHook(() => useRoom(undefined))
    await waitFor(() => expect(result.current.status).toBe('not_found'))
    expect(joinRoom).not.toHaveBeenCalled()
  })

  it('returns error for other failures and can retry', async () => {
    joinRoom.mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', '通信できませんでした'))
    joinRoom.mockResolvedValueOnce({ room_id: ROOM_ID, expires_at: EXPIRES_AT })
    const { result } = renderHook(() => useRoom(ROOM_ID))

    await waitFor(() => expect(result.current.status).toBe('error'))
    expect(result.current).toMatchObject({ message: '通信できませんでした' })

    act(() => result.current.retry())
    await waitFor(() => expect(result.current.status).toBe('ready'))
    expect(joinRoom).toHaveBeenCalledTimes(2)
  })
})
