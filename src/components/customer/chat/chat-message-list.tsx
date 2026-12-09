'use client'

import React from 'react'
import { Message, ChatRoom, ActiveOrderContext } from './chat-types'
import { ChatMessageBubble } from './chat-message-bubble'
import { BrandChatEmptyState } from '@/components/chat/brand-chat-empty-state'

interface ChatMessageListProps {
  messagesContainerRef: React.RefObject<HTMLDivElement | null>
  messagesEndRef: React.RefObject<HTMLDivElement | null>
  messagesLoading: boolean
  messages: Message[]
  sessionUserId?: string
  selectedRoom: ChatRoom | null
  isStoreOnline: boolean
  activeStoreLogo: string | null
  activeStoreTitle: string
  activeOrderContext: ActiveOrderContext | null
  onOpenFullscreenMedia: (media: {
    url: string
    type: 'image' | 'video'
  }) => void
}

export function ChatMessageList({
  messagesContainerRef,
  messagesEndRef,
  messagesLoading,
  messages,
  sessionUserId,
  selectedRoom,
  isStoreOnline,
  activeStoreLogo,
  activeStoreTitle,
  activeOrderContext,
  onOpenFullscreenMedia,
}: ChatMessageListProps) {
  return (
    <div
      ref={messagesContainerRef}
      className="min-h-0 flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-4 sm:p-5"
    >
      {messagesLoading ? (
        <div className="space-y-4 py-2">
          {/* Skeleton message 1 (left) */}
          <div className="flex animate-pulse items-end gap-2.5">
            <div className="h-8 w-8 shrink-0 rounded-full bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-14 w-48 rounded-2xl rounded-bl-sm bg-slate-200/60 dark:bg-slate-800/60" />
          </div>
          {/* Skeleton message 2 (right) */}
          <div className="flex animate-pulse items-end justify-end gap-2.5">
            <div className="h-10 w-36 rounded-2xl rounded-br-sm bg-slate-200/80 dark:bg-slate-800" />
          </div>
          {/* Skeleton message 3 (left) */}
          <div className="flex animate-pulse items-end gap-2.5">
            <div className="h-8 w-8 shrink-0 rounded-full bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-12 w-56 rounded-2xl rounded-bl-sm bg-slate-200/60 dark:bg-slate-800/60" />
          </div>
        </div>
      ) : messages.length === 0 ? (
        <BrandChatEmptyState />
      ) : (
        messages.map((msg) => (
          <ChatMessageBubble
            key={msg.id}
            msg={msg}
            sessionUserId={sessionUserId}
            selectedRoom={selectedRoom}
            isStoreOnline={isStoreOnline}
            activeStoreLogo={activeStoreLogo}
            activeStoreTitle={activeStoreTitle}
            activeOrderContext={activeOrderContext}
            onOpenFullscreenMedia={onOpenFullscreenMedia}
          />
        ))
      )}
      <div ref={messagesEndRef} />
    </div>
  )
}
