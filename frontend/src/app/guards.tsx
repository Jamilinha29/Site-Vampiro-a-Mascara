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

/** Área /user — apenas jogadores. Narrador e admin usam /admin. */
export function RequirePlayer() {
  const session = useAuthStore((s) => s.session)
  const role = session?.role

  if (role === 'narrator' || role === 'admin') {
    return <Navigate to="/admin" replace />
  }

  return <Outlet />
}
