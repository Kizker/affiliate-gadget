import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/auth'
import { toggleReviewLike } from '@/lib/review-likes-store'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: reviewId } = await params
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Silakan masuk terlebih dahulu untuk menyukai ulasan',
        },
        { status: 401 }
      )
    }

    const result = await toggleReviewLike(reviewId, session.user.id)

    return NextResponse.json({
      success: true,
      isLiked: result.isLiked,
      helpfulCount: result.newCount,
    })
  } catch (error: any) {
    console.error('Error toggling helpful vote:', error)
    const status = error.message === 'Ulasan tidak ditemukan' ? 404 : 500
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Gagal memperbarui jumlah bermanfaat',
      },
      { status }
    )
  }
}
