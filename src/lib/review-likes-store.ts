import fs from 'fs'
import path from 'path'
import prisma from '@/lib/db'

interface ReviewLikesData {
  // reviewId -> array of userIds who liked
  likes: Record<string, string[]>
}

let activeDataDir: string | null = null

function getDataDir(): string {
  if (activeDataDir) return activeDataDir
  const primaryDir = path.join(process.cwd(), '.data')
  try {
    if (!fs.existsSync(primaryDir)) {
      fs.mkdirSync(primaryDir, { recursive: true })
    }
    activeDataDir = primaryDir
    return activeDataDir
  } catch {
    const fallbackDir = path.join(
      process.env.TEMP || process.env.TMP || process.env.TMPDIR || '/tmp',
      'affiliate-gadget-data'
    )
    try {
      if (!fs.existsSync(fallbackDir)) {
        fs.mkdirSync(fallbackDir, { recursive: true })
      }
    } catch {}
    activeDataDir = fallbackDir
    return activeDataDir
  }
}

function getStorageFile(): string {
  const workerId = process.env.VITEST_POOL_ID || process.env.VITEST_WORKER_ID
  const dir = getDataDir()
  if (workerId !== undefined) {
    return path.join(dir, `review-likes-store-test-${workerId}.json`)
  }
  return path.join(dir, 'review-likes-store.json')
}

let cachedData: ReviewLikesData = { likes: {} }

function loadData(): ReviewLikesData {
  const dataFile = getStorageFile()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (fs.existsSync(dataFile)) {
        const content = fs.readFileSync(dataFile, 'utf-8')
        if (content.trim()) {
          const parsed = JSON.parse(content)
          if (parsed && typeof parsed === 'object') {
            cachedData = {
              likes:
                parsed.likes && typeof parsed.likes === 'object'
                  ? parsed.likes
                  : {},
            }
            return cachedData
          }
        }
      }
      return cachedData
    } catch {
      if (attempt === 2) return cachedData
    }
  }
  return cachedData
}

function saveData(data: ReviewLikesData): void {
  const dataFile = getStorageFile()
  try {
    fs.writeFileSync(dataFile, JSON.stringify(data, null, 2), 'utf-8')
    cachedData = data
  } catch (err) {
    console.warn('Notice saving review-likes-store, kept in-memory:', err)
    cachedData = data
  }
}

export function resetReviewLikesStoreForTesting(): void {
  cachedData = { likes: {} }
  const dataFile = getStorageFile()
  try {
    if (fs.existsSync(dataFile)) {
      fs.unlinkSync(dataFile)
    }
  } catch {}
}

export function hasUserLikedReview(reviewId: string, userId: string): boolean {
  if (!reviewId || !userId) return false
  const data = loadData()
  const users = data.likes[reviewId] || []
  return users.includes(userId)
}

export function getUserLikedReviewsMap(
  userId: string | null | undefined,
  reviewIds: string[]
): Record<string, boolean> {
  const result: Record<string, boolean> = {}
  if (!userId || !Array.isArray(reviewIds) || reviewIds.length === 0) {
    return result
  }
  const data = loadData()
  for (const rId of reviewIds) {
    const users = data.likes[rId] || []
    result[rId] = users.includes(userId)
  }
  return result
}

export async function toggleReviewLike(
  reviewId: string,
  userId: string
): Promise<{ isLiked: boolean; newCount: number }> {
  if (!reviewId || !userId) {
    throw new Error('reviewId and userId are required')
  }

  const data = loadData()
  if (!data.likes[reviewId]) {
    data.likes[reviewId] = []
  }

  const users = data.likes[reviewId]
  const userIndex = users.indexOf(userId)
  const isCurrentlyLiked = userIndex !== -1

  // 1. Fetch current review count from DB
  const currentReview = await prisma.review.findUnique({
    where: { id: reviewId },
    select: { id: true, helpfulCount: true },
  })

  if (!currentReview) {
    throw new Error('Ulasan tidak ditemukan')
  }

  let newCount = currentReview.helpfulCount || 0

  if (isCurrentlyLiked) {
    // UNLIKE: Remove user from liked list
    users.splice(userIndex, 1)
    newCount = Math.max(0, newCount - 1)

    // Update database
    await prisma.review.update({
      where: { id: reviewId },
      data: { helpfulCount: newCount },
    })

    saveData(data)
    return { isLiked: false, newCount }
  } else {
    // LIKE: Add user to liked list
    users.push(userId)
    newCount = newCount + 1

    // Update database
    await prisma.review.update({
      where: { id: reviewId },
      data: { helpfulCount: newCount },
    })

    saveData(data)
    return { isLiked: true, newCount }
  }
}
