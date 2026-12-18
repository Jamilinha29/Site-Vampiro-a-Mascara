import { useQuery } from '@tanstack/react-query'
import { api } from '../services/api'

export function useReferenceNames(kind: string, fallback: readonly string[]) {
  const query = useQuery({
    queryKey: ['reference-catalog', kind],
    queryFn: () => api.listReferenceCatalog(kind),
    staleTime: 30_000,
  })
  const names = (query.data ?? []).map((row) => row.name).filter(Boolean)
  return names.length ? names : [...fallback]
}

export function useReferenceGroups(kind: string, fallback: readonly string[]) {
  const query = useQuery({
    queryKey: ['reference-catalog', kind],
    queryFn: () => api.listReferenceCatalog(kind),
    staleTime: 30_000,
  })
  const groups = [
    ...new Set((query.data ?? []).map((row) => row.groupName?.trim() || '').filter((name) => name.length > 0)),
  ]
  return groups.length ? groups : [...fallback]
}
