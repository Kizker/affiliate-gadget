import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('Live Stream Chat Bubble Anti-Overflow & Mobile Compact Layout Verification', () => {
  it('verifies that live-stream-viewer.tsx truncates long mobile comments with ellipsis, expands max-w-full, removes Diskon Sematan Live badge, stretches pinned card full width, and reduces visible comment stack height', () => {
    const filePath = path.resolve(
      process.cwd(),
      'src/components/live/live-stream-viewer.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    // Floating comments bubble: single-line ellipsis truncation & tap-to-expand full message
    expect(content).toContain('[overflow-wrap:anywhere]')
    expect(content).toContain('[word-break:break-word]')
    expect(content).toContain('min-w-0 flex-1')
    expect(content).toContain('truncate')
    expect(content).toContain('expandedMsgId')
    expect(content).toContain('setExpandedMsgId')
    expect(content).toContain('maxLength={300}')
    expect(content).toContain('w-fit min-w-0 max-w-full')

    // Reduced comment stack height before fading (max-h-[24dvh])
    expect(content).toContain('max-h-[24dvh]')
    expect(content).not.toContain('max-h-[46dvh]')

    // Removed "Diskon Sematan Live (1x checkout)" badge & stretched pinned card full width
    expect(content).not.toContain('Diskon Sematan Live (1x checkout)')
    expect(content).toContain(
      'flex w-full max-w-full items-center justify-between gap-2.5 self-stretch rounded-2xl'
    )
  })

  it('verifies that live-stream-broadcaster.tsx has compact comment height, single-line ellipsis truncation, tap-to-expand, max 300 chars, and full-width pinned card', () => {
    const filePath = path.resolve(
      process.cwd(),
      'src/components/live/live-stream-broadcaster.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    expect(content).toContain('[overflow-wrap:anywhere]')
    expect(content).toContain('min-w-0 flex-1')
    expect(content).toContain('truncate')
    expect(content).toContain('expandedMsgId')
    expect(content).toContain('maxLength={300}')
    expect(content).toContain('max-h-[24dvh]')
    expect(content).not.toContain('max-h-[46dvh]')
    expect(content).toContain(
      'flex w-full max-w-full items-center justify-between gap-2.5 self-stretch rounded-2xl'
    )
  })

  it('verifies that live-chat-panel.tsx has min-w-0 and overflow-wrap anywhere', () => {
    const filePath = path.resolve(
      process.cwd(),
      'src/components/live/live-chat-panel.tsx'
    )
    const content = fs.readFileSync(filePath, 'utf-8')

    expect(content).toContain('[overflow-wrap:anywhere]')
    expect(content).toContain('[word-break:break-word]')
  })
})
