import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { PageLoader } from '../components/ui/PageLoader'
import { useValidatedSession } from '../hooks/useValidatedSession'

export function RequireNarrator() {
  const { session, expired, refreshing } = useValidatedSession()
  const location = useLocation()
  const from = `${location.pathname}${location.search}${location.hash}`

  if (refreshing) {
    return <PageLoader />
  }

  if (!session || expired) {
    return <Navigate to="/auth/login" replace state={{ from }} />
  }
  if (session.role !== 'narrator' && session.role !== 'admin') {
    return <Navigate to="/user" replace />
  }
  return <Outlet />
}
