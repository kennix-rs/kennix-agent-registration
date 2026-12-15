import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AgentFormStep } from '../components/AgentFormStep'
import { matchRank } from '../lib/pincodes'
import { fakeIndiaPost } from './indiaPost'

const session = { email: 'aman@northfield.example.com', verifiedAt: Date.now(), expiresAt: Date.now() + 30 * 60_000 }
const renderForm = () => render(<AgentFormStep session={session} onDone={() => {}} onExpired={() => {}}/>)

beforeEach(() => { sessionStorage.clear(); fakeIndiaPost() })
afterEach(() => vi.unstubAllGlobals())

describe('agent address ↔ pincode', () => {
  it('fills the state, city and location from a pincode and offers its localities', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(screen.getByLabelText(/^Pincode/), '500081')
    await waitFor(() => expect(screen.getByLabelText(/^Location/)).toHaveValue('Cyberabad'))
    expect(screen.getByLabelText(/^State/)).toHaveValue('Telangana')
    expect(screen.getByRole('combobox', { name: /^City/ })).toHaveValue('Hyderabad')
    await user.click(screen.getByRole('button', { name: 'Madhapur' }))
    expect(screen.getByLabelText(/^Location/)).toHaveValue('Madhapur')
    expect(screen.getByRole('button', { name: 'Madhapur' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('replaces a location the last pincode filled in, keeps a typed one, and types an unlisted district as Other', async () => {
    const user = userEvent.setup()
    renderForm()
    const pincode = screen.getByLabelText(/^Pincode/)
    await user.type(pincode, '500081')
    await waitFor(() => expect(screen.getByLabelText(/^Location/)).toHaveValue('Cyberabad'))
    await user.clear(pincode)
    await user.type(pincode, '500039')
    // "Uppal (K.V.Rangareddy)" → Uppal; the district isn't a listed city, so it is typed in as Other.
    await waitFor(() => expect(screen.getByLabelText(/^Location/)).toHaveValue('Uppal'))
    expect(screen.getByLabelText('City, typed')).toHaveValue('K.V.Rangareddy')

    await user.clear(screen.getByLabelText(/^Location/))
    await user.type(screen.getByLabelText(/^Location/), 'Sector 82 Market')
    await user.clear(pincode)
    await user.type(pincode, '160055')
    await waitFor(() => expect(screen.getByLabelText(/^State/)).toHaveValue('Punjab'))
    expect(screen.getByRole('combobox', { name: /^City/ })).toHaveValue('Mohali')
    expect(screen.getByLabelText(/^Location/)).toHaveValue('Sector 82 Market')
  })

  it('suggests places for a typed location, the chosen state first, and fills the rest', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.selectOptions(screen.getByLabelText(/^State/), 'Telangana')
    await user.type(screen.getByLabelText(/^Location/), 'Madhapur')
    const list = await screen.findByRole('listbox', { name: 'Matching places' }, { timeout: 3000 })
    const options = within(list).getAllByRole('option')
    expect(options).toHaveLength(2)
    expect(options[0]).toHaveTextContent('Madhapur · Hyderabad, Telangana · 500081')
    await user.click(options[0])
    expect(screen.getByLabelText(/^Pincode/)).toHaveValue('500081')
    expect(screen.getByRole('combobox', { name: /^City/ })).toHaveValue('Hyderabad')
    expect(screen.queryByRole('listbox', { name: 'Matching places' })).not.toBeInTheDocument()
  })

  it('says when a pincode is unknown or the look-up is down, and keeps what was typed', async () => {
    const user = userEvent.setup()
    renderForm()
    await user.type(screen.getByLabelText(/^Location/), 'Aerocity')
    const pincode = screen.getByLabelText(/^Pincode/)
    await user.type(pincode, '123456')
    expect(await screen.findByText('No post office found for 123456; check the pincode.')).toBeInTheDocument()
    await user.clear(pincode)
    await user.type(pincode, '999999')
    expect(await screen.findByText("Pincode look-up isn't available right now; type the details instead.")).toBeInTheDocument()
    expect(screen.getByLabelText(/^Location/)).toHaveValue('Aerocity')
    expect(pincode).toHaveValue('999999')
  })

  it('ranks the exact place name first', () => {
    expect(matchRank('Uppal', 'Uppal')).toBeLessThan(matchRank('Boduppal', 'Uppal'))
  })
})
