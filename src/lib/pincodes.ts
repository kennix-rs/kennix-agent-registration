// Pincode ↔ place look-ups (CRM corrections, item 7). In API mode the backend asks India Post and
// caches the answer; the preview (no backend) asks India Post's public directory directly.

export interface Place {
  name: string
  district: string
  state: string
  pincode: string
}

interface IndiaPostOffice { Name?: string; District?: string; State?: string; Pincode?: string }

async function indiaPost(path: string): Promise<Place[]> {
  const response = await fetch(`https://api.postalpincode.in${path}`)
  if (!response.ok) throw new Error("Pincode look-up isn't available right now; type the details instead")
  const body = await response.json() as { PostOffice?: IndiaPostOffice[] | null }[]
  return (body[0]?.PostOffice ?? []).map(office => ({ name: office.Name ?? '', district: office.District ?? '', state: office.State ?? '', pincode: office.Pincode ?? '' }))
}

export function lookupPincodeDirect(pincode: string): Promise<Place[]> {
  return /^\d{6}$/.test(pincode) ? indiaPost(`/pincode/${pincode}`) : Promise.resolve([])
}

/**
 * How well a place name matches what was typed: 0 the same name ("Uppal", "Uppal (K.V.Rangareddy)"),
 * 1 starts with it, 2 a word starts with it, 3 only contains it. The backend ranks the same way
 * (kennix/masterdata/pincodes.py), because India Post lists Boduppal before Uppal.
 */
export function matchRank(placeName: string, query: string): number {
  const name = placeName.toLowerCase()
  const typed = query.trim().toLowerCase()
  if (name === typed || name.startsWith(`${typed} (`)) return 0
  if (name.startsWith(typed)) return 1
  if (name.split(/[\s(\-.]+/).some(word => word.startsWith(typed))) return 2
  return 3
}

export function searchPlacesDirect(query: string): Promise<Place[]> {
  const name = query.trim()
  if (name.length < 3) return Promise.resolve([])
  return indiaPost(`/postoffice/${encodeURIComponent(name)}`)
    .then(places => [...places].sort((a, b) => matchRank(a.name, name) - matchRank(b.name, name)).slice(0, 30))
}

// Helpers for showing a looked-up place in the form (as the portals' PincodePlaceFields).

/** India Post writes "Jammu & Kashmir"; the form's states say "and". */
export function stateName(name: string, states: readonly string[]) {
  const plain = name.replace(/\s*&\s*/g, ' and ').trim()
  return states.find(state => state.toLowerCase() === plain.toLowerCase()) ?? plain
}

/** "Uppal (K.V.Rangareddy)" → "Uppal": India Post adds the district to tell same-named offices apart. */
export function placeName(name: string) {
  return name.replace(/\s*\([^)]*\)\s*$/, '').trim() || name
}
