import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke, ensureSession } = vi.hoisted(() => ({ invoke: vi.fn(), ensureSession: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ getSupabase: () => ({ functions: { invoke } }) }))
vi.mock('../auth/api', () => ({ ensureSession }))

import { createRoom, joinRoom, toApiError } from './api'
import { ApiError } from './types'

const ROOM_ID = '3f9a2c1e-7b4d-4e8a-9c1f-2b3d4e5f6a7b'
const ROOM = { room_id: ROOM_ID, expires_at: '2026-11-21T04:00:00.000Z' }

function httpError(status: number, body: unknown): FunctionsHttpError {
  return new FunctionsHttpError(new Response(JSON.stringify(body), { status }))
}

describe('rooms api', () => {
  beforeEach(() => {
    invoke.mockReset()
    ensureSession.mockReset()
    ensureSession.mockResolvedValue('user-1')
  })

  it('createRoom signs in and calls create-room', async () => {
    invoke.mockResolvedValue({ data: ROOM, error: null })
    await expect(createRoom()).resolves.toEqual(ROOM)
    expect(ensureSession).toHaveBeenCalled()
    expect(invoke).toHaveBeenCalledWith('create-room', { method: 'POST', body: undefined })
  })

  it('joinRoom sends room_id to join-room', async () => {
    invoke.mockResolvedValue({ data: ROOM, error: null })
    await expect(joinRoom(ROOM_ID)).resolves.toEqual(ROOM)
    expect(invoke).toHaveBeenCalledWith('join-room', { method: 'POST', body: { room_id: ROOM_ID } })
  })

  it('joinRoom rejects malformed IDs as ROOM_NOT_FOUND without calling the server', async () => {
    await expect(joinRoom('not-a-uuid')).rejects.toMatchObject({ code: 'ROOM_NOT_FOUND' })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('reads { code, message } from function errors', async () => {
    invoke.mockResolvedValue({ data: null, error: httpError(410, { code: 'ROOM_EXPIRED', message: '期限切れ' }) })
    const error = await joinRoom(ROOM_ID).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ code: 'ROOM_EXPIRED', message: '期限切れ' })
  })

  it('turns sign-in failures into UNAUTHENTICATED', async () => {
    ensureSession.mockRejectedValue(new Error('anonymous sign-ins are disabled'))
    await expect(createRoom()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('treats 401 responses from the Supabase gateway as UNAUTHENTICATED', async () => {
    const gateway = httpError(401, { code: 'UNAUTHORIZED_INVALID_JWT_FORMAT', message: 'Invalid JWT format' })
    await expect(toApiError(gateway)).resolves.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('treats unknown codes and network failures as INTERNAL_ERROR', async () => {
    await expect(toApiError(httpError(500, { code: 'SOMETHING_NEW' }))).resolves.toMatchObject({
      code: 'INTERNAL_ERROR',
    })
    await expect(toApiError(httpError(502, 'Bad Gateway'))).resolves.toMatchObject({ code: 'INTERNAL_ERROR' })
    await expect(toApiError(new FunctionsFetchError(new Error('offline')))).resolves.toMatchObject({
      code: 'INTERNAL_ERROR',
    })
  })
})
