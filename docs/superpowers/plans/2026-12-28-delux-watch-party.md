# Delux Watch Party Implementation Plan

> For agentic workers: use the executing-plans skill to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add a secure synchronized watch-party and 3D cinema experience to the existing Anonim section.

**Architecture:** FastAPI + PostgreSQL own rooms, memberships, approvals and playback state; LiveKit provides authenticated voice transport; React polls authenticated room state and renders supported providers in a responsive CSS 3D theater.

**Tech Stack:** FastAPI, Pydantic, asyncpg, livekit-api, React 18, Vite, livekit-client, CSS 3D transforms.

**Spec:** docs/superpowers/specs/2026-12-28-delux-watch-party-design.md

## Global Constraints
- Preserve existing anonymous text chat and voice-room functionality.
- Require authenticated account membership and validate origin on mutations.
- Never store API keys in frontend or source control.
- Accept only supported YouTube HTTPS links and direct HTTPS MP4/WebM URLs for synchronized playback.
- External OTT services remain links; no bypass, restream or unsupported embed.
- 4K depends on source, device, network and provider support.

## Review Focus
- Invalid, non-HTTPS and private/local media URLs are rejected.
- Last member leaving closes room and invalidates active proposal.
- Duplicate or stale votes cannot count twice.
- Proposal approval electorate is snapshotted when the proposal is created.
- Host disconnect and expired heartbeat cannot leave a room permanently occupied.

---

### Task 1: Backend contract and tests
Files: create backend/watch_party.py and tests/test_watch_party.py.
Interfaces: normalize_media_source(url) returns a validated source descriptor; create/join/proposal/vote/playback Pydantic request models use strict extra-field rejection. Proposal electorate is snapshotted at creation; every non-proposer snapshot member must approve.
- [ ] Add failing unit tests for YouTube ID parsing, direct HTTPS media validation, invalid/private URL rejection, capacity bounds, proposal-vote requirements, and strict request models.
- [ ] Run pytest tests/test_watch_party.py -q; confirm failure because the module/contracts do not exist.
- [ ] Implement schemas and pure validation helpers in backend/watch_party.py.
- [ ] Run targeted tests and confirm pass.

### Task 2: Persistent room and proposal API
Files: modify backend/watch_party.py, backend/main.py and tests/test_watch_party.py.
Interfaces: init_watch_party(); authenticated routes under /api/v1/watch-party for create, join, leave, heartbeat, state, propose, vote, playback and chat. Use existing current_user, _db, _check_origin and server-side LiveKit environment variables.
- [ ] Add tests for capacity limit, room-code validation, single pending proposal, vote access, and playback-host authorization.
- [ ] Verify those new tests fail before route implementation.
- [ ] Implement PostgreSQL tables, transaction locking, access checks, LiveKit JWT minting, event cursor, heartbeat cleanup and router registration/startup.
- [ ] Run targeted tests and the existing backend suite.

### Task 3: Watch Party frontend and 3D room
Files: create src/WatchParty.jsx and src/watch-party.css; modify src/main.jsx.
- [ ] Add Watch Party component and wire a third Anonim hub card without removing text/voice cards.
- [ ] Implement create/join, member list, approval prompt, source catalog, YouTube/direct-media player, host playback controls, event feed, voice connection and responsive perspective cinema room.
- [ ] Add reduced-motion and mobile layout handling.
- [ ] Run npm run build and inspect build output.

### Task 4: Full verification and deployment
- [ ] Run pytest -q.
- [ ] Run npm run build.
- [ ] Review diff for secrets, unsafe URL handling, unsupported provider claims and preservation of existing Anonim flows.
- [ ] Merge the tested feature branch into Render's configured hfm-foundation branch; confirm auto-deploy from service state.
- [ ] Verify Render deployment status and live health checks; report provider/player limitations separately.