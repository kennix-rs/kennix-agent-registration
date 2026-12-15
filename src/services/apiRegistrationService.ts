/**
 * The agent form on the KENNIX backend (kennix-rs/kennix-backend, `/public/agent-registration/`).
 * The backend emails the code through AWS SES and enforces the same limits as the preview; on
 * staging it can also return the code (`previewCode`) so the form can be tried without a mailbox.
 * The verification token proves the email for 30 minutes and is kept for this tab only.
 */
import type { Place } from '../lib/pincodes'
import { agentSchema, emailSchema, normaliseMobile, type AgentForm } from '../lib/schema'
import {
  RegistrationError, SESSION_KEY,
  type ManagerOption, type OtpChallenge, type RegisteredAgent, type RegistrationService, type Session,
} from './registrationService'

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || 'http://localhost:8000/api/v1'
const BASE = `${API_URL}/public/agent-registration`

interface ApiError { code?: string; message?: string }

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, method === 'GET'
      ? { method }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  } catch {
    throw new RegistrationError('Could not reach KENNIX. Check your connection and try again.', 'network')
  }
  if (response.ok) return (await response.json()) as T
  const error = (await response.json().catch(() => ({}))) as ApiError
  if (response.status === 429 && !error.message) throw new RegistrationError('Too many attempts. Wait a minute and try again.', 'rate_limited')
  throw new RegistrationError(error.message || 'Something went wrong. Try again.', error.code || 'error')
}

function readSession(): Session | null {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null') as Session | null } catch { return null }
}

export class ApiRegistrationService implements RegistrationService {
  private managerList: Promise<ManagerOption[]> | null = null

  async requestOtp(rawEmail: string): Promise<OtpChallenge> {
    const parsed = emailSchema.safeParse(rawEmail)
    if (!parsed.success) throw new RegistrationError('Enter a valid email address', 'invalid_email')
    const now = Date.now()
    const answer = await call<{ email: string; expiresIn: number; resendAfter: number; previewCode: string | null }>('POST', '/code/', { email: parsed.data })
    return { email: answer.email, expiresAt: now + answer.expiresIn * 1000, resendAt: now + answer.resendAfter * 1000, previewCode: answer.previewCode ?? undefined }
  }

  async verifyOtp(rawEmail: string, rawCode: string): Promise<Session> {
    const now = Date.now()
    const answer = await call<{ email: string; verificationToken: string; expiresIn: number }>('POST', '/verify/', { email: rawEmail.trim().toLowerCase(), code: rawCode.replace(/\D/g, '') })
    const session: Session = { email: answer.email, verifiedAt: now, expiresAt: now + answer.expiresIn * 1000, token: answer.verificationToken }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
    return session
  }

  currentSession(): Session | null {
    const session = readSession()
    return session?.token && session.expiresAt > Date.now() ? session : null
  }

  signOut() { sessionStorage.removeItem(SESSION_KEY) }

  managers(): Promise<ManagerOption[]> {
    this.managerList ??= call<{ managers: ManagerOption[] }>('GET', '/options/')
      .then(options => options.managers)
      .catch(() => { this.managerList = null; return [] })
    return this.managerList
  }

  // India Post through the backend, which only answers an agent with a verified email.
  async lookupPincode(pincode: string): Promise<Place[]> {
    if (!/^\d{6}$/.test(pincode)) return []
    return call<Place[]>('POST', '/pincode/', { verificationToken: this.token(), pincode })
  }

  async searchPlaces(query: string): Promise<Place[]> {
    if (query.trim().length < 3) return []
    return call<Place[]>('POST', '/places/', { verificationToken: this.token(), q: query.trim() })
  }

  private token() {
    const token = this.currentSession()?.token
    if (!token) throw new RegistrationError('Your verification has expired. Verify your email again.', 'session_expired')
    return token
  }

  async submit(form: AgentForm): Promise<RegisteredAgent> {
    const session = this.currentSession()
    if (!session?.token) throw new RegistrationError('Your verification has expired. Verify your email again.', 'session_expired')
    const parsed = agentSchema.safeParse(form)
    if (!parsed.success) throw new RegistrationError(parsed.error.issues[0]?.message ?? 'Check the form', 'invalid')
    const data = parsed.data
    const otherAreas = [...new Set(data.otherAreas)]
    let answer: { id: string; agentName: string; email: string }
    try {
      answer = await call('POST', '/', {
        verificationToken: session.token,
        agentName: data.agentName, agencyName: data.agencyName, mobile: data.mobile, alternateMobile: data.alternateMobile,
        address: data.address, location: data.location, city: data.city, state: data.state, pincode: data.pincode,
        primaryWorkArea: data.primaryWorkArea, otherAreas, landTypes: data.landTypes,
        brokeragePercent: data.brokeragePercent, kennixManager: data.kennixManager || null, website: data.website,
      })
    } catch (error) {
      if (error instanceof RegistrationError && error.code === 'session_expired') this.signOut()
      throw error
    }
    this.signOut()
    const managers = await this.managers()
    return {
      id: answer.id, agentName: answer.agentName, agencyName: data.agencyName,
      mobile: normaliseMobile(data.mobile) ?? data.mobile, alternateMobile: data.alternateMobile ? normaliseMobile(data.alternateMobile) ?? '' : '',
      email: answer.email, address: data.address, location: data.location, city: data.city, state: data.state, pincode: data.pincode,
      primaryWorkArea: data.primaryWorkArea, otherAreas, landTypes: data.landTypes, brokeragePercent: Number(data.brokeragePercent),
      kennixManager: managers.find(manager => manager.id === data.kennixManager)?.name ?? '',
      status: 'Active', source: 'Self-registration',
      emailVerifiedAt: new Date(session.verifiedAt).toISOString(), submittedAt: new Date().toISOString(),
    }
  }
}
