import { useCallback, useEffect, useState } from 'react'

export interface Message {
  id: string
  ticketId: string
  senderId: string
  content: string
  isFromAdmin: boolean
  createdAt: string | Date
}

const REFRESH_MS = 5000

/**
 * The open ticket's messages, asked from the server every few seconds while the tab is in view.
 * Not Supabase Realtime: that needs the browser to read the ticket tables directly, which
 * migration 6 closed. `load` is a server action that checks who may read the ticket; pass a
 * stable function.
 */
export function useChatMessages(
  ticketId: string | null,
  initialMessages: Message[],
  load: (ticketId: string) => Promise<Message[] | null>,
) {
  const [loaded, setLoaded] = useState<{ ticketId: string; messages: Message[] } | null>(null)

  const refresh = useCallback(async () => {
    if (!ticketId) return
    try {
      const messages = await load(ticketId)
      if (messages) setLoaded({ ticketId, messages })
    } catch {
      // Offline or signed out: keep what is shown, the next round tries again
    }
  }, [ticketId, load])

  useEffect(() => {
    const refreshIfVisible = () => {
      if (!document.hidden) void refresh()
    }
    refreshIfVisible()
    const timer = setInterval(refreshIfVisible, REFRESH_MS)
    document.addEventListener('visibilitychange', refreshIfVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
    }
  }, [refresh])

  return { messages: loaded?.ticketId === ticketId ? loaded.messages : initialMessages, refresh }
}
