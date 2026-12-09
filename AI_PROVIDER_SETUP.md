# DELUX AI Provider Rotation

The assistant uses an OpenAI-compatible chat-completions API from the FastAPI backend. API keys are server-side only and must never be placed in frontend code or committed to Git.

## Free-provider slots

The assistant only loads a provider slot when its `IS_FREE` variable is explicitly set to `true`. This is an owner attestation, not an automatic price checker: confirm the provider and selected model are genuinely free before setting it.

Primary slot (shares the existing Game Arena provider settings):

- `GAME_AI_API_KEY`
- `GAME_AI_BASE_URL`
- `GAME_AI_MODEL`
- `DELUX_AI_PRIMARY_IS_FREE=true`

Additional slots (2 through 5):

- `DELUX_AI_PROVIDER_2_API_KEY`
- `DELUX_AI_PROVIDER_2_BASE_URL`
- `DELUX_AI_PROVIDER_2_MODEL`
- `DELUX_AI_PROVIDER_2_IS_FREE=true`

Repeat the same four variables for provider slots 3, 4, and 5. Use each provider's own API key, HTTPS base URL, and free model identifier. Do not reuse one provider's key while pretending it is another provider.

Set these in the Render **deluxhacktools-api** service environment settings. Values are secrets; do not paste keys into GitHub, website code, screenshots, or chat.

## Automatic failover behavior

- The system rotates through configured, explicitly free slots.
- HTTP 402/429 quota responses temporarily pause that provider for 12 hours; invalid credentials/model responses pause for 24 hours; transient upstream failures pause for 45 seconds.
- The next available provider is tried automatically.
- If every configured free provider is unavailable, the API returns a clear temporary-unavailable error. It does not switch to an unmarked or paid provider.
- Provider quota replenishment is controlled by each provider. This system cannot refill tokens, speed up resets, or guarantee unlimited free use.

One assistant turn uses up to four model requests: analysis, safety review, answer synthesis, and final-output safety review. Daily free quotas therefore count down faster than one request per question.

## Availability

The current Render API service uses the Free compute plan. Free Render web services spin down after 15 minutes without inbound traffic and wake on the next request. Keeping the API continuously awake requires a paid Render compute plan; the code cannot override the hosting plan's sleep behavior.

## Safety

User code is treated as untrusted input and is never executed by this assistant. The model stages are review roles using one configured model/provider pool; they are not separate independently trained AI systems. The final drafted answer is held until a separate safety review approves it.
