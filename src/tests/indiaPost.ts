import { vi } from 'vitest'

/** Stands in for api.postalpincode.in so tests never call the internet. */
export function fakeIndiaPost() {
  const offices: Record<string, { Name: string; District: string; State: string; Pincode: string }[]> = {
    '/pincode/160055': [{ Name: 'Sector 82', District: 'Mohali', State: 'Punjab', Pincode: '160055' }],
    '/pincode/500081': [
      { Name: 'Cyberabad', District: 'Hyderabad', State: 'Telangana', Pincode: '500081' },
      { Name: 'Madhapur', District: 'Hyderabad', State: 'Telangana', Pincode: '500081' },
    ],
    '/pincode/500039': [{ Name: 'Uppal (K.V.Rangareddy)', District: 'K.V.Rangareddy', State: 'Telangana', Pincode: '500039' }],
    '/postoffice/Madhapur': [
      { Name: 'Madhapur', District: 'Nayagarh', State: 'Odisha', Pincode: '752078' },
      { Name: 'Madhapur', District: 'Hyderabad', State: 'Telangana', Pincode: '500081' },
    ],
  }
  const fetch = vi.fn(async (url: string) => {
    const path = url.replace('https://api.postalpincode.in', '')
    if (path === '/pincode/999999') throw new TypeError('network down')
    const found = offices[path]
    return new Response(JSON.stringify([found ? { Status: 'Success', PostOffice: found } : { Status: 'Error', PostOffice: null }]), { status: 200 })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
