import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Send, X } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useForm } from 'react-hook-form'
import { citiesOf } from '../lib/indiaPlaces'
import { matchRank, placeName, stateName, type Place } from '../lib/pincodes'
import { agentSchema, emptyAgentForm, LAND_TYPES, STATES, type AgentForm } from '../lib/schema'

const OTHER_CITY = '__other__'
import { RegistrationError, type ManagerOption, type RegisteredAgent, type Session } from '../services/registrationService'
import { registrationService } from '../services/service'
import { Alert, Button, Field } from './ui'

export function AgentFormStep({ session, onDone, onExpired }: { session: Session; onDone: (agent: RegisteredAgent) => void; onExpired: () => void }) {
  const { register, handleSubmit, watch, setValue, getValues, formState: { errors, isSubmitting, submitCount } } = useForm<AgentForm>({
    resolver: zodResolver(agentSchema), defaultValues: emptyAgentForm, mode: 'onTouched',
  })
  const [area, setArea] = useState('')
  const [error, setError] = useState('')
  const [managers, setManagers] = useState<ManagerOption[]>([])
  useEffect(() => { let live = true; void registrationService.managers().then(list => { if (live) setManagers(list) }); return () => { live = false } }, [])
  const otherAreas = watch('otherAreas')
  // State → City picker (CRM corrections, item 6): a listed city, or Other to type one.
  const state = watch('state')
  const city = watch('city')
  const [cityOther, setCityOther] = useState(false)
  const showCityInput = cityOther || (city !== '' && !citiesOf(state).includes(city))

  // Pincode ↔ location look-up (India Post), as in the KENNIX portals: a 6-digit pincode fills the
  // state, city and location and offers its other localities; typing a location offers matching
  // places with their pincodes. Everything stays editable, and a failed look-up keeps what was typed.
  const [localities, setLocalities] = useState<Place[]>([])
  const [suggestions, setSuggestions] = useState<Place[]>([])
  const [pincodeNote, setPincodeNote] = useState('')
  const [typed, setTyped] = useState('')
  const filledLocation = useRef<string | null>(null) // the location the last pincode filled in, never one typed
  const pincodeTicket = useRef(0)
  const searchTicket = useRef(0)
  const filled = { shouldValidate: true, shouldTouch: true }
  const fillPlace = (place: Place, location?: string) => {
    const placeState = stateName(place.state, STATES)
    if ((STATES as readonly string[]).includes(placeState)) {
      // The listed city when India Post's district is one, else the district, typed in as Other.
      const placeCity = citiesOf(placeState).find(item => item.toLowerCase() === place.district.toLowerCase()) ?? place.district
      setValue('state', placeState as AgentForm['state'], filled)
      setCityOther(!citiesOf(placeState).includes(placeCity))
      setValue('city', placeCity, filled)
    }
    setValue('pincode', place.pincode, filled)
    if (location !== undefined) { filledLocation.current = location; setValue('location', location, filled) }
  }
  const changePincode = (raw: string) => {
    const pincode = raw.replace(/\D/g, '').slice(0, 6)
    if (pincode !== raw) setValue('pincode', pincode)
    setLocalities([])
    setPincodeNote('')
    if (pincode.length !== 6) return
    const ticket = ++pincodeTicket.current
    setPincodeNote('Looking up the pincode…')
    registrationService.lookupPincode(pincode).then(places => {
      if (ticket !== pincodeTicket.current) return
      if (!places.length) { setPincodeNote(`No post office found for ${pincode}; check the pincode.`); return }
      const current = getValues('location')
      const keep = current.trim() !== '' && current !== filledLocation.current
      fillPlace(places[0], keep ? undefined : placeName(places[0].name))
      setLocalities(places)
      setPincodeNote('')
    }).catch(() => { if (ticket === pincodeTicket.current) setPincodeNote("Pincode look-up isn't available right now; type the details instead.") })
  }
  useEffect(() => {
    const query = typed.trim()
    if (query.length < 3) { setSuggestions([]); return undefined }
    const ticket = ++searchTicket.current
    const timer = window.setTimeout(() => {
      registrationService.searchPlaces(query).then(places => {
        if (ticket !== searchTicket.current) return
        // Best name match first; among equal matches, places in the chosen state first.
        const outside = (place: Place) => (stateName(place.state, STATES) === state ? 0 : 1)
        setSuggestions([...places].sort((a, b) => matchRank(a.name, query) - matchRank(b.name, query) || outside(a) - outside(b)).slice(0, 8))
      }).catch(() => { if (ticket === searchTicket.current) setSuggestions([]) })
    }, 450)
    return () => window.clearTimeout(timer)
  }, [typed, state])
  const choose = (place: Place) => {
    fillPlace(place, placeName(place.name))
    setSuggestions([])
    setTyped('')
    setLocalities([])
    setPincodeNote('')
  }
  const location = watch('location')

  const addArea = () => {
    const value = area.trim()
    if (value && !otherAreas.some(item => item.toLowerCase() === value.toLowerCase())) setValue('otherAreas', [...otherAreas, value], { shouldValidate: true })
    setArea('')
  }
  const onAreaKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); addArea() }
  }
  const submit = async (form: AgentForm) => {
    setError('')
    try {
      onDone(await registrationService.submit(form))
    } catch (failure) {
      if (failure instanceof RegistrationError && failure.code === 'session_expired') { onExpired(); return }
      setError(failure instanceof RegistrationError ? failure.message : 'Could not submit the form. Try again.')
    }
  }
  const err = (name: keyof AgentForm) => errors[name]?.message as string | undefined
  const invalid = (name: keyof AgentForm) => (errors[name] ? true : undefined)
  const errorCount = Object.keys(errors).length

  return <form onSubmit={handleSubmit(submit)} className="space-y-7" noValidate>
    <div>
      <h2 className="text-xl font-bold text-slate-950">Your details</h2>
      <p className="mt-1 text-sm text-slate-600">Fields marked <b className="text-red-600">*</b> are required. Verified email: <strong className="text-slate-900">{session.email}</strong></p>
    </div>

    <fieldset className="space-y-4">
      <legend className="section-label mb-3">Agent and agency</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Agent name" required error={err('agentName')} htmlFor="agentName"><input id="agentName" autoComplete="name" aria-invalid={invalid('agentName')} {...register('agentName')}/></Field>
        <Field label="Agency name" required error={err('agencyName')} htmlFor="agencyName"><input id="agencyName" autoComplete="organization" aria-invalid={invalid('agencyName')} {...register('agencyName')}/></Field>
        <Field label="Mobile no" required error={err('mobile')} htmlFor="mobile"><input id="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" aria-invalid={invalid('mobile')} {...register('mobile')}/></Field>
        <Field label="Alternate / WhatsApp no" error={err('alternateMobile')} htmlFor="alternateMobile"><input id="alternateMobile" type="tel" inputMode="tel" aria-invalid={invalid('alternateMobile')} {...register('alternateMobile')}/></Field>
        <Field label="Email id" hint="Verified with the code" htmlFor="emailShown"><input id="emailShown" value={session.email} readOnly className="!bg-slate-50 !text-slate-600"/></Field>
      </div>
    </fieldset>

    <fieldset className="space-y-4">
      <legend className="section-label mb-3">Address</legend>
      <Field label="Address" required error={err('address')} htmlFor="address"><textarea id="address" autoComplete="street-address" aria-invalid={invalid('address')} {...register('address')}/></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Location" required error={err('location')} hint="Locality, e.g. Aerocity; pick a match to fill the pincode" htmlFor="location">
          <div className="relative">
            <input id="location" autoComplete="off" aria-autocomplete="list" aria-invalid={invalid('location')} {...register('location', {
              onChange: event => { filledLocation.current = null; setTyped(event.target.value) },
              onBlur: () => { window.setTimeout(() => setSuggestions([]), 200) },
            })}/>
            {suggestions.length > 0 && <div role="listbox" aria-label="Matching places" className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
              {suggestions.map(place => <button type="button" role="option" aria-selected={false} key={`${place.name}-${place.pincode}`} onMouseDown={event => event.preventDefault()} onClick={() => choose(place)} className="block w-full rounded-lg px-3 py-2 text-left text-[13px] hover:bg-slate-50"><strong className="text-slate-900">{place.name}</strong> <span className="text-slate-500">· {place.district}, {stateName(place.state, STATES)} · {place.pincode}</span></button>)}
            </div>}
          </div>
        </Field>
        <Field label="State" required error={err('state')} htmlFor="state"><select id="state" aria-invalid={invalid('state')} {...register('state', { onChange: () => { setCityOther(false); setValue('city', '', { shouldValidate: submitCount > 0 }) } })}><option value="">Choose state…</option>{STATES.map(state => <option key={state}>{state}</option>)}</select></Field>
        <Field label="City" required error={err('city')} htmlFor="city"><select id="city" aria-invalid={invalid('city')} disabled={!state} value={showCityInput ? OTHER_CITY : city} onChange={event => { const other = event.target.value === OTHER_CITY; setCityOther(other); setValue('city', other ? '' : event.target.value, { shouldValidate: true, shouldTouch: true }) }}><option value="">{state ? 'Choose city…' : 'Choose the state first'}</option>{citiesOf(state).map(item => <option key={item}>{item}</option>)}<option value={OTHER_CITY}>Other (type the city)</option></select>{showCityInput && <input aria-label="City, typed" autoComplete="address-level2" className="mt-2" value={city} onChange={event => setValue('city', event.target.value, { shouldValidate: true, shouldTouch: true })} placeholder="Type the city"/>}</Field>
        <Field label="Pincode" required error={err('pincode')} htmlFor="pincode"><input id="pincode" inputMode="numeric" autoComplete="postal-code" maxLength={6} placeholder="6 digits, fills the rest" aria-invalid={invalid('pincode')} {...register('pincode', { onChange: event => changePincode(event.target.value) })}/>
          {pincodeNote && <small aria-live="polite">{pincodeNote}</small>}
          {localities.length > 1 && <div className="mt-1 flex flex-wrap gap-1.5" aria-label="Localities with this pincode">{localities.map(place => {
            const name = placeName(place.name)
            return <button type="button" key={`${place.name}-${place.pincode}`} aria-pressed={location === name} onClick={() => { filledLocation.current = name; setValue('location', name, filled) }} className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${location === name ? 'border-teal-500 bg-teal-50 text-teal-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{name}</button>
          })}</div>}
        </Field>
      </div>
    </fieldset>

    <fieldset className="space-y-4">
      <legend className="section-label mb-3">Where and what you deal in</legend>
      <Field label="Primary work area" required error={err('primaryWorkArea')} hint="The area you know best, e.g. New Chandigarh" htmlFor="primaryWorkArea"><input id="primaryWorkArea" aria-invalid={invalid('primaryWorkArea')} {...register('primaryWorkArea')}/></Field>
      <Field label="Other areas" error={err('otherAreas')} hint="Press Enter or Add after each area" htmlFor="otherArea">
        <div className="flex gap-2"><input id="otherArea" value={area} onChange={event => setArea(event.target.value)} onKeyDown={onAreaKey} placeholder="e.g. Kharar"/><Button type="button" variant="secondary" onClick={addArea} aria-label="Add area"><Plus size={16}/>Add</Button></div>
        {otherAreas.length > 0 && <ul className="mt-1 flex flex-wrap gap-2" aria-label="Other areas">{otherAreas.map(item => <li key={item} className="chip">{item}<button type="button" onClick={() => setValue('otherAreas', otherAreas.filter(value => value !== item))} aria-label={`Remove ${item}`} className="grid h-5 w-5 place-items-center rounded-full hover:bg-teal-100"><X size={12}/></button></li>)}</ul>}
      </Field>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-slate-700">Land type</legend>
        <div className="grid gap-2 sm:grid-cols-2">{LAND_TYPES.map(type => <label key={type} className="choice"><input type="checkbox" value={type} {...register('landTypes')}/>{type}</label>)}</div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Brokerage %" required error={err('brokeragePercent')} hint="Your usual commission, e.g. 1 or 1.5" htmlFor="brokeragePercent"><input id="brokeragePercent" inputMode="decimal" aria-invalid={invalid('brokeragePercent')} {...register('brokeragePercent')}/></Field>
        <Field label="KENNIX manager name" hint="The KENNIX person you work with, if any" htmlFor="kennixManager"><select id="kennixManager" {...register('kennixManager')}><option value="">Not sure / none yet</option>{managers.map(manager => <option key={manager.id} value={manager.id}>{manager.name}</option>)}</select></Field>
      </div>
    </fieldset>

    {/* Honeypot: invisible to people, tempting to bots. */}
    <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden"><label>Website<input tabIndex={-1} autoComplete="off" {...register('website')}/></label></div>

    {submitCount > 0 && errorCount > 0 && <Alert>Please fix the {errorCount} highlighted {errorCount === 1 ? 'field' : 'fields'}.</Alert>}
    {error && <Alert>{error}</Alert>}
    <Button type="submit" className="w-full sm:w-auto" disabled={isSubmitting}>{isSubmitting ? 'Submitting…' : <><Send size={16}/> Join the KENNIX agent network</>}</Button>
  </form>
}
