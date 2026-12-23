import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, type CoinCode } from '../../services/api'
import { useToast } from '../ui/useToast'

const COINS: { id: CoinCode; label: string }[] = [
 { id: 'gold', label: 'Ouro' },
 { id: 'silver', label: 'Prata' },
 { id: 'copper', label: 'Bronze' },
]

type Props = {
 sessionId: string
 participant: string
 live: boolean
}

export function MesaCoinGrant({ sessionId, participant, live }: Props) {
 const [coin, setCoin] = useState<CoinCode>('silver')
 const [amount, setAmount] = useState(5)
 const opIdRef = useRef<string | null>(null)
 const qc = useQueryClient()
 const { push } = useToast()

 useEffect(() => {
 opIdRef.current = null
 }, [sessionId, participant, coin, amount])

 const grant = useMutation({
 mutationFn: () => {
 opIdRef.current ??= crypto.randomUUID()
 return api.adminGrantCoins({
 sessionId,
 participantDisplayName: participant,
 coin,
 amount: Math.max(1, Math.round(amount)),
 operationId: opIdRef.current,
 })
 },
 onSuccess: () => {
 opIdRef.current = null
 push('Moedas enviadas ao jogador.', 'success')
 void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
 void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
 void qc.invalidateQueries({ queryKey: ['admin-mesa-handout', sessionId] })
 void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
 },
 onError: (e: Error) => {
 if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
 opIdRef.current = null
 }
 push(e.message, 'error')
 },
 })

 return (
 <div className="mt-4 border-t border-outline-variant/30 pt-3">
 <p className="text-xs uppercase text-on-surface-variant">Moedas para este jogador</p>
 <div className="mt-2 inline-form-row sm:items-end">
 <label className="text-xs uppercase text-on-surface-variant">
 Tipo
 <select
 className="input-feudal mt-1 block w-full py-1 pl-2 text-sm normal-case sm:w-auto sm:min-w-[6.5rem]"
 value={coin}
 onChange={(e) => setCoin(e.target.value as CoinCode)}
 >
 {COINS.map((c) => (
 <option key={c.id} value={c.id}>
 {c.label}
 </option>
 ))}
 </select>
 </label>
 <label className="text-xs uppercase text-on-surface-variant">
 Quantidade
 <input
 type="number"
 min={1}
 className="input-feudal mt-1 block w-full py-1 pl-2 text-sm normal-case sm:w-24"
 value={amount}
 onChange={(e) => setAmount(Number(e.target.value) || 1)}
 />
 </label>
 <button
 type="button"
 className="btn-primary shrink-0 whitespace-nowrap text-xs sm:self-end"
 disabled={!participant || !live || grant.isPending}
 onClick={() => grant.mutate()}
 >
 {grant.isPending ? 'Enviando…' : 'Enviar moedas'}
 </button>
 </div>
 </div>
 )
}
