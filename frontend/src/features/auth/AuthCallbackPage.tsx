import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  consumePendingAuthFlow,
  consumePendingAuthRedirect,
  consumePendingAuthRemember,
  resolvePostAuthDestination,
} from '../../lib/authRedirect'
import { getSupabaseBrowser } from '../../lib/supabaseBrowser'
import { api } from '../../services/api'
import { useAuthStore } from '../../stores/authStore'
import { AuthAmbient, AuthHeader } from './AuthChrome'

const pkceExchangeCache = new Map<string, Promise<{ error: Error | null }>>()

function formatProviderError(code: string | null, description: string | null): string {
  const raw = (description || code || '').trim()
  const combined = `${code ?? ''} ${description ?? ''}`.toLowerCase()
  if (combined.includes('access_denied') || combined.includes('cancel') || combined.includes('denied')) {
    return 'A autorização com o Google foi cancelada.'
  }
  if (combined.includes('provider is not enabled') || combined.includes('unsupported provider')) {
    return 'O login com Google precisa ser habilitado no painel de Autenticação do Supabase.'
  }
  if (combined.includes('redirect') && combined.includes('url')) {
    return 'A URL de retorno do login não está liberada nas configurações do Supabase.'
  }
  return raw || 'Não foi possível concluir o retorno da autenticação.'
}

export function AuthCallbackPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const setSession = useAuthStore((s) => s.setSession)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    async function finalize() {
      const sb = getSupabaseBrowser()
      if (!sb) {
        if (active) setError('Autenticação Supabase não configurada neste navegador.')
        return
      }

      const rawHash = window.location.hash || ''
      const hashParams = new URLSearchParams(rawHash.replace(/^#/, ''))
      const type = params.get('type') || hashParams.get('type')
      const code = params.get('code')
      const flow = params.get('flow') === 'adm' ? 'adm' : consumePendingAuthFlow()
      const remember = consumePendingAuthRemember()

      // Redireciona recuperação antes de consumir o código PKCE de uso único
      if (type === 'recovery') {
        navigate(`/auth/recover${window.location.search}${rawHash}`, { replace: true })
        return
      }

      const oauthError = params.get('error') || hashParams.get('error')
      const oauthErrorDesc = params.get('error_description') || hashParams.get('error_description')
      if (oauthError || oauthErrorDesc) {
        if (active) setError(formatProviderError(oauthError, oauthErrorDesc))
        return
      }

      try {
        if (code) {
          let pending = pkceExchangeCache.get(code)
          if (!pending) {
            pending = sb.auth.exchangeCodeForSession(code).then(({ error: exErr }) => ({ error: exErr }))
            pkceExchangeCache.set(code, pending)
          }
          const { error: exErr } = await pending
          if (exErr) throw exErr
        } else {
          const accessToken = hashParams.get('access_token')
          const refreshToken = hashParams.get('refresh_token')
          if (accessToken && refreshToken) {
            const { error: hashErr } = await sb.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            })
            if (hashErr) throw hashErr
          }
        }

        const { data, error: sessErr } = await sb.auth.getSession()
        if (sessErr) throw sessErr
        const session = data.session

        if (!session?.access_token || !session.user?.email) {
          throw new Error('Não foi possível validar o retorno da autenticação.')
        }

        const displayName =
          String(
            session.user.user_metadata?.full_name ||
              session.user.user_metadata?.name ||
              session.user.email.split('@')[0] ||
              'Viajante',
          )

        setSession(
          {
            accessToken: session.access_token,
            refreshToken: session.refresh_token ?? undefined,
            expiresAt: session.expires_at ?? undefined,
            userId: session.user.id,
            email: session.user.email,
            displayName,
            role: 'player',
          },
          remember,
        )

        const profile = await api.meProfile()
        const resolvedRole = (profile.role === 'admin' || profile.role === 'narrator'
          ? profile.role
          : 'player') as 'player' | 'narrator' | 'admin'

        setSession(
          {
            accessToken: session.access_token,
            refreshToken: session.refresh_token ?? undefined,
            expiresAt: session.expires_at ?? undefined,
            userId: session.user.id,
            email: profile.email,
            displayName: profile.displayName || displayName,
            role: resolvedRole,
          },
          remember,
        )

        const requestedNext = consumePendingAuthRedirect()
        if (flow === 'adm') {
          if (resolvedRole !== 'admin' && resolvedRole !== 'narrator') {
            await sb.auth.signOut().catch(() => undefined)
            useAuthStore.getState().logout()
            if (active) {
              setError('Esta conta Google não tem permissão de narrador ou administrador no portal ADM.')
            }
            return
          }
          navigate(resolvePostAuthDestination(resolvedRole, requestedNext), { replace: true })
          return
        }

        navigate(resolvePostAuthDestination(resolvedRole, requestedNext), { replace: true })
      } catch (err) {
        await sb.auth.signOut().catch(() => undefined)
        useAuthStore.getState().clearSession()
        if (active) {
          setError(err instanceof Error ? err.message : 'Falha ao concluir autenticação com o provedor.')
        }
      }
    }

    void finalize()
    return () => {
      active = false
    }
  }, [navigate, params, setSession])

  return (
    <div className="auth-portal-shell relative flex w-full min-w-0 flex-col overflow-hidden bg-surface-container-lowest text-on-surface">
      <AuthAmbient />
      <AuthHeader />
      <main className="safe-pb relative z-10 flex min-h-0 w-full flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-outline-variant bg-surface-container-low/95 p-8 text-center shadow-2xl backdrop-blur-md">
          <p className="font-label-sm text-xs tracking-[0.25em] text-secondary uppercase">Crônicas de Beladona</p>
          <h1 className="font-serif text-xl font-semibold text-on-surface">
            {error ? 'Não foi possível abrir o portal' : 'Validando seu selo…'}
          </h1>
          {error ? (
            <>
              <p className="text-sm text-primary">{error}</p>
              <div className="pt-2">
                <Link to="/auth/login" className="btn-secondary inline-flex px-4 py-2 text-sm">
                  Voltar ao login
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-on-surface-variant">Conectando sua sessão ao acervo da crônica.</p>
          )}
        </div>
      </main>
    </div>
  )
}
