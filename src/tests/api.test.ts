import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyAgentForm, type AgentForm } from '../lib/schema'
import { ApiRegistrationService } from '../services/apiRegistrationService'
import { RegistrationError, SESSION_KEY } from '../services/registrationService'

const MANAGER = '6f9d6a52-0d8e-4f1e-9b0a-6a0f4d2b9c11'
const form: AgentForm = {
  ...emptyAgentForm,
  agentName: 'Aman Khurana', agencyName: 'Northfield Realty', mobile: '+91 98150 12001', alternateMobile: '',
  address: 'SCO 12, Sector 82', location: 'Aerocity', city: 'Mohali', state: 'Punjab', pincode: '160055',
  primaryWorkArea: 'Aerocity', otherAreas: ['Kharar', 'Kharar'], landTypes: ['Open Plots'], brokeragePercent: '1.5', kennixManager: MANAGER,
}

type Call = { url: string; method: string; body: Record<string, unknown> | null }
let calls: Call[] = []
let replies: Record<string, { status: number; body: unknown }> = {}

const reply = (status: number, body: unknown) => ({ status, body })

beforeEach(() => {
  calls = []
  sessionStorage.clear()
  replies = {
    'POST /code/': reply(201, { email: 'aman@northfield.example.com', expiresIn: 600, resendAfter: 30, previewCode: '123456' }),
    'POST /verify/': reply(200, { email: 'aman@northfield.example.com', verificationToken: 'signed-token', expiresIn: 1800 }),
    'GET /options/': reply(200, { managers: [{ id: MANAGER, name: 'Neha Sharma' }], landTypes: [] }),
    'POST /pincode/': reply(200, [{ name: 'Madhapur', district: 'Hyderabad', state: 'Telangana', pincode: '500081' }]),
    'POST /places/': reply(200, []),
    'POST /': reply(201, { id: 'AG-1009', agentName: 'Aman Khurana', email: 'aman@northfield.example.com' }),
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = url.split('/public/agent-registration')[1]
    const method = init.method ?? 'GET'
    calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null })
    const answer = replies[`${method} ${path}`] ?? reply(404, { code: 'not_found', message: 'Not found.' })
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'Content-Type': 'application/json' } })
  }))
})
afterEach(() => vi.unstubAllGlobals())

const verified = async (service: ApiRegistrationService) => {
  await service.requestOtp(' Aman@Northfield.example.com ')
  return service.verifyOtp('aman@northfield.example.com', '123 456')
}

describe('agent form on the backend', () => {
  it('asks the backend for a code and shows the staging preview code', async () => {
    const challenge = await new ApiRegistrationService().requestOtp(' Aman@Northfield.example.com ')
    expect(calls[0]).toMatchObject({ method: 'POST', body: { email: 'aman@northfield.example.com' } })
    expect(challenge.previewCode).toBe('123456')
    expect(challenge.resendAt - Date.now()).toBeGreaterThan(25_000)
  })

  it('keeps the verification token for this tab and submits the form with it', async () => {
    const service = new ApiRegistrationService()
    const session = await verified(service)
    expect(calls[1].body).toEqual({ email: 'aman@northfield.example.com', code: '123456' })
    expect(service.currentSession()?.token).toBe('signed-token')
    expect(session.expiresAt - Date.now()).toBeGreaterThan(29 * 60_000)

    const agent = await service.submit(form)
    const sent = calls.find(call => call.method === 'POST' && call.url.endsWith('/public/agent-registration/'))!
    expect(sent.body).toMatchObject({ verificationToken: 'signed-token', agentName: 'Aman Khurana', otherAreas: ['Kharar'], landTypes: ['Open Plots'], brokeragePercent: '1.5', kennixManager: MANAGER, website: '' })
    expect(agent).toMatchObject({ id: 'AG-1009', kennixManager: 'Neha Sharma', primaryWorkArea: 'Aerocity', status: 'Active' })
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('sends no manager when none is chosen', async () => {
    const service = new ApiRegistrationService()
    await verified(service)
    await service.submit({ ...form, kennixManager: '' })
    expect(calls.find(call => call.url.endsWith('/agent-registration/'))?.body).toMatchObject({ kennixManager: null })
  })

  it("shows the backend's own message when it refuses", async () => {
    const service = new ApiRegistrationService()
    await verified(service)
    replies['POST /'] = reply(409, { code: 'duplicate_mobile', message: 'An agent is already registered with this mobile number' })
    await expect(service.submit(form)).rejects.toMatchObject({ code: 'duplicate_mobile', message: 'An agent is already registered with this mobile number' })
    expect(service.currentSession()).not.toBeNull()

    replies['POST /verify/'] = reply(400, { code: 'wrong_code', message: 'That code is not right. 4 tries left.' })
    await expect(service.verifyOtp('aman@northfield.example.com', '000000')).rejects.toBeInstanceOf(RegistrationError)
  })

  it('signs out when the verification has expired', async () => {
    const service = new ApiRegistrationService()
    await verified(service)
    replies['POST /'] = reply(401, { code: 'session_expired', message: 'Your verification has expired. Verify your email again.' })
    await expect(service.submit(form)).rejects.toMatchObject({ code: 'session_expired' })
    expect(service.currentSession()).toBeNull()
  })

  it('loads the managers once and copes with the backend being down', async () => {
    const service = new ApiRegistrationService()
    expect(await service.managers()).toEqual([{ id: MANAGER, name: 'Neha Sharma' }])
    await service.managers()
    expect(calls.filter(call => call.method === 'GET')).toHaveLength(1)

    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const offline = new ApiRegistrationService()
    expect(await offline.managers()).toEqual([])
    await expect(offline.requestOtp('a@b.example.com')).rejects.toMatchObject({ code: 'network' })
  })

  it('looks pincodes and places up through the backend with the verification token', async () => {
    const service = new ApiRegistrationService()
    await expect(service.lookupPincode('500081')).rejects.toMatchObject({ code: 'session_expired' })
    await verified(service)
    expect(await service.lookupPincode('500081')).toEqual([{ name: 'Madhapur', district: 'Hyderabad', state: 'Telangana', pincode: '500081' }])
    expect(calls.at(-1)).toMatchObject({ method: 'POST', body: { verificationToken: 'signed-token', pincode: '500081' } })
    await service.searchPlaces(' Madhapur ')
    expect(calls.at(-1)).toMatchObject({ method: 'POST', body: { verificationToken: 'signed-token', q: 'Madhapur' } })
    const before = calls.length
    expect(await service.lookupPincode('5000')).toEqual([])
    expect(await service.searchPlaces('Ma')).toEqual([])
    expect(calls.length).toBe(before) // too short to ask
  })
})
