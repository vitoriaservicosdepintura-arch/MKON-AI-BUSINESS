import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AuthError, Session } from '@supabase/supabase-js'
import { supabase, isConfigured } from './supabase'
import { isDemoActive, DEMO, exitDemo } from './demo'

type Admin = { id: string; full_name: string; email: string }
type SignInResult = { ok: true } | { ok: false; message: string }

type AuthState = {
  session: Session | null
  admin: Admin | null
  /** true enquanto se confirma a sessão e o registo de proprietário (nunca fica preso: há timeouts) */
  loading: boolean
  isDemo: boolean
  /** motivo concreto quando há sessão mas não foi possível validar o proprietário */
  authError: string | null
  signIn: (email: string, password: string) => Promise<SignInResult>
  signOut: () => Promise<void>
  /** repete a validação do proprietário (botão "Tentar novamente") */
  retryAdmin: () => void
}

const noop = async () => { }
const Ctx = createContext<AuthState>({
  session: null, admin: null, loading: true, isDemo: false, authError: null,
  signIn: async () => ({ ok: false, message: '' }), signOut: noop, retryAdmin: () => { },
})
export const useAuth = () => useContext(Ctx)

/* ------------------------------------------------------------------ */
class TimeoutError extends Error { constructor(what: string) { super(`timeout:${what}`) } }

/** Garante que nenhum pedido deixa a interface presa para sempre. */
function withTimeout<T>(p: PromiseLike<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(what)), ms)
    Promise.resolve(p).then(
      (v) => { clearTimeout(t); resolve(v) },
      (e) => { clearTimeout(t); reject(e) },
    )
  })
}

/** Testa se o servidor Supabase responde (projetos gratuitos são pausados por inatividade). */
export async function checkConnection(): Promise<'ok' | 'unreachable'> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url) return 'unreachable'
  try {
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 7000)
    const res = await fetch(`${url.trim()}/auth/v1/health`, { headers: { apikey: (key ?? '').trim() }, signal: ctl.signal })
    clearTimeout(t)
    return res.status < 500 ? 'ok' : 'unreachable'
  } catch { return 'unreachable' }
}

const UNREACHABLE_MSG =
  'O servidor Supabase não respondeu. Em projetos gratuitos o projeto é pausado após alguns dias sem uso: abra supabase.com/dashboard, escolha o projeto e clique em "Restore project". Confirme também a ligação à internet e o VITE_SUPABASE_URL no ficheiro .env.'

function explainAuthError(err: AuthError): string {
  const msg = (err.message ?? '').toLowerCase()
  if (msg.includes('invalid login credentials')) return 'Email ou palavra-passe incorretos.'
  if (msg.includes('email not confirmed')) return 'O email ainda não foi confirmado. No Supabase: Authentication → Users → abra o utilizador e use "Confirm email" (ou desative "Confirm email" em Providers → Email).'
  if (err.status === 429 || msg.includes('rate limit') || msg.includes('too many')) return 'Demasiadas tentativas. Aguarde um minuto e tente de novo.'
  if (msg.includes('invalid api key') || msg.includes('apikey')) return 'A chave VITE_SUPABASE_ANON_KEY do ficheiro .env é inválida. Copie a "anon public" em Project Settings → API e reinicie o servidor (npm run dev).'
  if (msg.includes('failed to fetch') || msg.includes('network')) return UNREACHABLE_MSG
  return `Não foi possível iniciar sessão: ${err.message}`
}

/* ------------------------------------------------------------------ */
type AdminLookup = { admin: Admin | null; error: string | null }

async function lookupAdmin(userId: string): Promise<AdminLookup> {
  const select = () => supabase.from('administrators').select('id, full_name, email').eq('id', userId).maybeSingle()

  const first = await withTimeout(select(), 12000, 'administrators')
  // PGRST116 / "0 rows" = não existe linha para este utilizador (não é uma falha de leitura)
  const noRow = (e: { code?: string; message?: string } | null) => !!e && (e.code === 'PGRST116' || /0 rows/i.test(e.message ?? ''))
  if (first.error && !noRow(first.error)) return { admin: null, error: `Não foi possível ler a tabela administrators: ${first.error.message}` }
  if (first.data) return { admin: first.data as Admin, error: null }

  // Ainda não há registo: se não existir nenhum proprietário, o primeiro utilizador autenticado reclama-o.
  // (Resolve o caso em que o utilizador foi criado no Supabase antes do trigger existir.)
  const claim = await withTimeout(supabase.rpc('claim_owner'), 12000, 'claim_owner')
  if (!claim.error && claim.data === true) {
    const again = await withTimeout(select(), 12000, 'administrators')
    if (again.data) return { admin: again.data as Admin, error: null }
  }
  return { admin: null, error: null } // autenticado mas sem registo de proprietário
}

/* ------------------------------------------------------------------ */
export function AuthProvider({ children }: { children: ReactNode }) {
  const demo = isDemoActive()
  const [session, setSession] = useState<Session | null>(null)
  const [admin, setAdmin] = useState<Admin | null>(demo ? DEMO.admin : null)
  const [booting, setBooting] = useState(!demo && isConfigured)
  const [checkedFor, setCheckedFor] = useState<string | null>(null) // user id cujo proprietário já foi verificado
  const [authError, setAuthError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const userId = session?.user.id ?? null

  // 1) Sessão inicial + alterações de sessão
  useEffect(() => {
    if (demo || !isConfigured) return
    let alive = true

    withTimeout(supabase.auth.getSession(), 10000, 'getSession')
      .then(({ data }) => { if (alive) setSession(data.session) })
      .catch(async () => {
        if (!alive) return
        setSession(null)
        if ((await checkConnection()) === 'unreachable') setAuthError(UNREACHABLE_MSG)
      })
      .finally(() => { if (alive) setBooting(false) })

    // Atenção: não fazer pedidos ao Supabase dentro deste callback (pode bloquear o cliente).
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => { if (alive) setSession(s) })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [demo])

  // 2) Validar o proprietário — apenas quando muda o utilizador (renovar o token não repete)
  useEffect(() => {
    if (demo || !isConfigured) return
    if (!userId) { setAdmin(null); setCheckedFor(null); return }
    let alive = true
    setAuthError(null)
    lookupAdmin(userId)
      .then((r) => { if (!alive) return; setAdmin(r.admin); setAuthError(r.error) })
      .catch(async (e) => {
        if (!alive) return
        setAdmin(null)
        const unreachable = (await checkConnection()) === 'unreachable'
        setAuthError(unreachable || e instanceof TimeoutError ? UNREACHABLE_MSG : `Erro ao validar o proprietário: ${e instanceof Error ? e.message : String(e)}`)
      })
      .finally(() => { if (alive) setCheckedFor(userId) })
    return () => { alive = false }
  }, [userId, demo, tick])

  const signIn = useCallback<AuthState['signIn']>(async (email, password) => {
    try {
      const { data, error } = await withTimeout(supabase.auth.signInWithPassword({ email: email.trim(), password }), 15000, 'login')
      if (error) return { ok: false, message: explainAuthError(error) }
      setAuthError(null)
      setSession(data.session)
      return { ok: true }
    } catch (e) {
      if (e instanceof TimeoutError || (e instanceof TypeError)) {
        return { ok: false, message: (await checkConnection()) === 'unreachable' ? UNREACHABLE_MSG : 'O servidor demorou demasiado a responder. Tente novamente.' }
      }
      return { ok: false, message: `Não foi possível iniciar sessão: ${e instanceof Error ? e.message : String(e)}` }
    }
  }, [])

  const signOut = useCallback(async () => {
    if (demo) { exitDemo(); return }
    try { await withTimeout(supabase.auth.signOut(), 8000, 'logout') } catch { /* limpa localmente na mesma */ }
    setSession(null); setAdmin(null); setCheckedFor(null)
  }, [demo])

  const retryAdmin = useCallback(() => { setCheckedFor(null); setTick((n) => n + 1) }, [])

  // "A verificar" até a sessão existir E o proprietário ter sido confirmado — sem flash de "acesso não autorizado"
  const loading = !demo && (booting || (!!userId && checkedFor !== userId))

  const value = useMemo<AuthState>(
    () => ({ session, admin, loading, isDemo: demo, authError, signIn, signOut, retryAdmin }),
    [session, admin, loading, demo, authError, signIn, signOut, retryAdmin],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
