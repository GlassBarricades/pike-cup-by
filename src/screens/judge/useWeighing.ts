import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { addCatch } from '../../features/tournament/api'
import { tournamentKeys } from '../../features/tournament/hooks'
import type { CatchRow } from '../../features/tournament/types'
import { describeCatch, matchingNewCatch, type WeighInput, type WeighTarget } from './weighing'

type Check = {
  input: WeighInput
  known: Set<string>
  state: 'checking' | 'match' | 'review' | 'unavailable'
}

type Args = {
  tournamentId: string
  userId: string
  minFishWeight: number | null
  blockedReason: string | null
  showJournal: (input: WeighInput) => void
}

export function useWeighing({ tournamentId, userId, minFishWeight, blockedReason, showJournal }: Args) {
  const client = useQueryClient()
  const key = tournamentKeys.catches(tournamentId)
  const [target, setTarget] = useState<WeighTarget | null>(null)
  const [receipt, setReceipt] = useState<string | null>(null)
  const [check, setCheck] = useState<Check | null>(null)
  const sending = useRef(false)

  useEffect(() => {
    if (!receipt) return
    const id = window.setTimeout(() => setReceipt(null), 4200)
    return () => window.clearTimeout(id)
  }, [receipt])

  async function checkJournal({ input, known }: Check) {
    setCheck({ input, known, state: 'checking' })
    try {
      // A transport error does not prove that the insert failed. Never blindly replay it.
      await client.refetchQueries({ queryKey: key, exact: true }, { throwOnError: true })
      const query = client.getQueryState<CatchRow[]>(key)
      if (!query?.data || query.fetchStatus !== 'idle' || query.status !== 'success') {
        setCheck({ input, known, state: 'unavailable' })
        return
      }
      const match = matchingNewCatch(input, userId, known, query.data)
      setCheck({ input, known, state: match ? 'match' : 'review' })
    } catch {
      setCheck({ input, known, state: 'unavailable' })
    }
  }

  const save = useMutation({
    retry: false,
    networkMode: 'always',
    onMutate: async () => {
      await client.cancelQueries({ queryKey: key, exact: true })
      return new Set((client.getQueryData<CatchRow[]>(key) ?? []).map((row) => row.id))
    },
    mutationFn: (input: WeighInput) => addCatch({
      entryId: input.subject.entryId,
      rosterMemberId: input.subject.memberId,
      miniTourId: input.mini.id,
      weightGrams: input.grams,
      userId,
      tournamentId,
      species: input.species,
      counted: minFishWeight != null && input.grams < minFishWeight ? false : undefined,
    }),
    onSuccess: (row, input) => {
      client.setQueryData<CatchRow[]>(key, (rows = []) =>
        rows.some((item) => item.id === row.id) ? rows : [row, ...rows])
      setTarget(null)
      setReceipt(describeCatch(input) + (row.counted === false ? ' · вне зачёта' : ''))
    },
    onError: (_error, input, known) => {
      setTarget(null)
      showJournal(input)
      void checkJournal({ input, known: known ?? new Set(), state: 'checking' })
    },
    onSettled: () => { sending.current = false },
  })

  return {
    target,
    receipt,
    check,
    checkAgain: () => { if (check) void checkJournal(check) },
    dismissCheck: () => setCheck(null),
    open: (next: WeighTarget) => {
      if (check || sending.current) return
      setReceipt(null)
      setTarget(next)
    },
    close: () => { if (!sending.current) setTarget(null) },
    saving: save.isPending,
    submit: (input: WeighInput) => {
      if (!target || blockedReason || sending.current || check || !navigator.onLine) return
      sending.current = true
      save.mutate(input)
    },
  }
}
