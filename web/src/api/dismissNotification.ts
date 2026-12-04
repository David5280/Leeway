// Dismissing a notification in the inbox. The row goes at once, before the
// server answers, and the unread count with it; if the server refuses, the
// row comes back where it was. Waiting for the answer, and then for every
// screen's numbers to be read again, is what made Dismiss feel slow.

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { call, type Output } from './client'

/** The inbox's place in the cache, as useAction keys it. */
export const INBOX_KEY = ['action', 'list_notifications', {}] as const

type Inbox = Output<'list_notifications'>
type Item = Inbox['items'][number]

/** The inbox without one notification, counting one fewer unread if it was. */
export function withoutItem(inbox: Inbox, id: string): Inbox {
  const gone = inbox.items.find((item) => item.id === id)
  return {
    items: inbox.items.filter((item) => item.id !== id),
    unread: gone?.readAt === null ? inbox.unread - 1 : inbox.unread,
  }
}

/** Takes a notification out of the inbox, at once; the error names it if that fails. */
export function useDismissNotification() {
  const client = useQueryClient()
  return useMutation<Output<'dismiss_notification'>, Error, Item, { before?: Inbox }>({
    mutationFn: (item) => call('dismiss_notification', { id: item.id }),
    onMutate: async (item) => {
      // A read already on its way could land after this and bring the row back.
      await client.cancelQueries({ queryKey: INBOX_KEY })
      const before = client.getQueryData<Inbox>(INBOX_KEY)
      client.setQueryData<Inbox>(INBOX_KEY, (inbox) => inbox && withoutItem(inbox, item.id))
      return { before }
    },
    onError: (_error, _item, context) => client.setQueryData(INBOX_KEY, context?.before),
    // Dismissing a bill's change can move that bill's amount, so every screen reads again.
    onSettled: () => client.invalidateQueries({ queryKey: ['action'] }),
  })
}
