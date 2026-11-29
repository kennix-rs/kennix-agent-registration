import { ApiRegistrationService } from './apiRegistrationService'
import { LocalRegistrationService, type RegistrationService } from './registrationService'

/** `VITE_DATA_MODE=api` uses the KENNIX backend; anything else keeps the browser preview. */
export const DATA_MODE: 'local' | 'api' = import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'local'

export const registrationService: RegistrationService = DATA_MODE === 'api' ? new ApiRegistrationService() : new LocalRegistrationService()
