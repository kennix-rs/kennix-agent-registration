# KENNIX Agent Registration

A public, mobile-first form where real-estate agents join the KENNIX Land Sourcing **Agent Pool**. Agents sign in without a password: a 6-digit code to their email proves the address is theirs and keeps bots out. A submitted agent joins the pool as **Active**; KENNIX can deactivate them later in the Land Sourcing portal.

It runs in one of two modes, picked at build time:

- **API mode** (`VITE_DATA_MODE=api`): `ApiRegistrationService` (`src/services/apiRegistrationService.ts`) talks to the KENNIX backend (`kennix-rs/kennix-backend`, `/public/agent-registration/`). The code is emailed through AWS SES, the KENNIX managers come from the backend, and a submitted agent joins the Land Sourcing Agent Pool. On staging the backend can also return the code so the form can be tried without a mailbox.
- **Preview** (the default): `LocalRegistrationService` keeps everything in the browser and shows the code on screen.

`src/services/service.ts` picks one.

## The form

Required fields (bold in the requirement sheet) are marked `*`.

| Field | Rules |
|---|---|
| **Agent name**, **Agency name** | required |
| **Mobile no** | required; Indian mobile, `+91`/`0` prefixes accepted, stored as 10 digits |
| Alternate / WhatsApp no | optional; same format |
| E-mail id | the verified email (set by the OTP step) |
| **Address**, **Location**, **City** | required |
| **State** | required; Indian states and union territories |
| **Pincode** | required; 6 digits |
| **Primary work area** | required |
| Other areas | optional; up to 15 |
| Land type | optional; any of Open Plots, Commercial Plots, Independent Houses, Commercial Lands |
| **Brokerage %** | required; more than 0 and at most 10, up to 2 decimals |
| KENNIX manager name | optional; the Land Sourcing team (relationship managers) |
| Agent status | not on the public form: new agents are Active |

## Anti-spam

- A code expires after **10 minutes**; a new one can be sent after **30 seconds**; at most **3 codes per email per 15 minutes**; **5 wrong tries** void a code.
- A verified email stays valid for **30 minutes** to fill the form, then the agent verifies again.
- One agent per email and per mobile number.
- A hidden honeypot field rejects bot submissions.

The backend enforces the same limits (plus per-IP throttling) and stores codes hashed.

## Run and check

```bash
npm install
npm run dev -- --port 5177
# API mode against AWS staging:
VITE_DATA_MODE=api VITE_API_URL=https://3-106-109-132.sslip.io/api/v1 npm run dev -- --port 5177
npm run lint && npm run typecheck && npm test && npm run build
```

## Hosting

Netlify site `kennix-form`. For API mode set the site's environment variables `VITE_DATA_MODE=api` and `VITE_API_URL` (the backend's `/api/v1` root), then redeploy. The backend's CORS settings must allow the site.
