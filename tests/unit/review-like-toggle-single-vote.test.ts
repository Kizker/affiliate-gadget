import { describe, it, expect, vi, beforeAll } from 'vitest'
import {
  hasUserLikedReview,
  getUserLikedReviewsMap,
  toggleReviewLike,
  resetReviewLikesStoreForTesting,
} from '@/lib/review-likes-store'

let mockCount = 5

// Mock prisma.review
vi.mock('@/lib/db', () => {
  return {
    default: {
      review: {
        findUnique: vi.fn().mockImplementation(async ({ where }) => {
          if (where.id === 'rev-exists') {
            return { id: 'rev-exists', helpfulCount: mockCount }
          }
          return null
        }),
        update: vi.fn().mockImplementation(async ({ where, data }) => {
          mockCount = data.helpfulCount
          return { id: where.id, helpfulCount: mockCount }
        }),
      },
    },
  }
})

describe('Review Like & Unlike Toggle Per Account Test Suite', () => {
  const userIdA = 'usr-asrock-123'
  const userIdB = 'usr-fauzan-456'
  const reviewId = 'rev-exists'

  beforeAll(() => {
    resetReviewLikesStoreForTesting()
    mockCount = 5
  })

  it('1. User A pertama kali menyukai ulasan -> isLiked: true, helpfulCount bertambah +1', async () => {
    const res1 = await toggleReviewLike(reviewId, userIdA)
    expect(res1.isLiked).toBe(true)
    expect(res1.newCount).toBe(6)

    expect(hasUserLikedReview(reviewId, userIdA)).toBe(true)
    expect(hasUserLikedReview(reviewId, userIdB)).toBe(false)
  })

  it('2. User A menekan tombol kembali -> UNLIKE: isLiked: false, helpfulCount berkurang -1', async () => {
    // User A menekan kedua kali
    const res2 = await toggleReviewLike(reviewId, userIdA)
    expect(res2.isLiked).toBe(false)
    expect(res2.newCount).toBe(5)

    expect(hasUserLikedReview(reviewId, userIdA)).toBe(false)
  })

  it('3. User A menekan tombol ketiga kali -> LIKE kembali: isLiked: true, helpfulCount naik lagi', async () => {
    const res3 = await toggleReviewLike(reviewId, userIdA)
    expect(res3.isLiked).toBe(true)
    expect(res3.newCount).toBe(6)

    expect(hasUserLikedReview(reviewId, userIdA)).toBe(true)
  })

  it('4. User B juga menyukai ulasan yang sama -> user B like terpisah dan count bertambah menjadi 7', async () => {
    const resB = await toggleReviewLike(reviewId, userIdB)
    expect(resB.isLiked).toBe(true)
    expect(resB.newCount).toBe(7)

    expect(hasUserLikedReview(reviewId, userIdA)).toBe(true)
    expect(hasUserLikedReview(reviewId, userIdB)).toBe(true)
  })

  it('5. getUserLikedReviewsMap mengembalikan mapping status like untuk akun yang login', () => {
    const mapA = getUserLikedReviewsMap(userIdA, [reviewId, 'rev-other'])
    expect(mapA[reviewId]).toBe(true)
    expect(mapA['rev-other']).toBe(false)

    const mapGuest = getUserLikedReviewsMap(null, [reviewId])
    expect(mapGuest).toEqual({})
  })
})
