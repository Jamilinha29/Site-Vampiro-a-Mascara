import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { PageLoader } from '../components/ui/PageLoader'
import { useValidatedSession } from '../hooks/useValidatedSession'
import { useAuthStore } from '../stores/authStore'

export function RequireAuth() {
  const { session, expired, refreshing } = useValidatedSession()
  const location = useLocation()
  const from = `${location.pathname}${location.search}${location.hash}`

  if (refreshing) {
    return <PageLoader />
  }

  if (!session || expired) {
    return <Navigate to="/auth/login" replace state={{ from }} />
  }

  return <Outlet />
}

/** Área /user — acessível a jogadores, narradores e admins autenticados (permite jogar em outras mesas). */
export function RequirePlayer() {
  const session = useAuthStore((s) => s.session)
  if (!session) {
    return <Navigate to="/auth/login" replace />
  }
  return <Outlet />
}
