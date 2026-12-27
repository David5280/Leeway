// Saving toward several costs in one press: added one after the other, with
// one wait and one refresh for all of them, even when one of them is refused.

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { call, type Input } from './client'

export function useAddFunds() {
  const client = useQueryClient()
  return useMutation<void, Error, Input<'add_sinking_fund'>[]>({
    mutationFn: async (funds) => {
      for (const fund of funds) await call('add_sinking_fund', fund)
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['action'] }),
  })
}
