import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  findUserUnique: vi.fn(),
}))

vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: mocks.findUserUnique } } }))

import { createTRPCContext } from './trpc'

describe('createTRPCContext account authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getServerSession.mockResolvedValue({ user: { id: 'operator-1', name: 'Operator' } })
    mocks.findUserUnique.mockResolvedValue({ id: 'operator-1' })
  })

  it('returns a null session when no user is signed in', async () => {
    mocks.getServerSession.mockResolvedValueOnce(null)

    const context = await createTRPCContext()

    expect(context.session).toBeNull()
    expect(mocks.findUserUnique).not.toHaveBeenCalled()
  })

  it('keeps the session for an existing account', async () => {
    const context = await createTRPCContext()

    expect(context.session?.user.id).toBe('operator-1')
    expect(mocks.findUserUnique).toHaveBeenCalledWith({
      where: { id: 'operator-1' },
      select: { id: true },
    })
  })

  it('removes a deleted account from protected request context', async () => {
    mocks.findUserUnique.mockResolvedValueOnce(null)

    const context = await createTRPCContext()

    expect(context.session).toBeNull()
  })
})
