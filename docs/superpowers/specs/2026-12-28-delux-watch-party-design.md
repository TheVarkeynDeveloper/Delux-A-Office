# Delux Watch Party Design

## Intent
Add a social cinema experience inside the existing Anonim section of Delux Hack Tools. Friends can create or join an invite-code room, request media selection, approve or reject proposals, watch supported media in sync, use room voice, and see an interactive perspective 3D cinema room on desktop and mobile.

## Goals
- Preserve current anonymous text chat and voice-room flows.
- Add authenticated invite-code Watch Party rooms with bounded membership.
- Notify every other active member when someone requests to choose a film; require unanimous approval before accepting the proposal.
- Synchronize supported YouTube embeds and direct, legally shareable media URLs using server-authoritative playback state.
- Include links to official free/ad-supported services and public-domain archives.
- Add a responsive CSS 3D theater with member seats and room controls.
- Use existing PostgreSQL, cookie-session auth, FastAPI, LiveKit, React/Vite and live deployment configuration.

## Non-goals and constraints
- Do not download, proxy, restream, bypass DRM, bypass geo-blocking, or embed services that prohibit embedding.
- Netflix, Disney+, Exxen and similar services remain official external links; no account/session sharing or DRM circumvention.
- YouTube embed and direct media playback can only be synchronized where the provider supports browser playback. External services open in their official site and cannot promise synchronized playback.
- 4K/Ultra HD is source/device/network dependent. Never upscale or promise 4K for sources that do not provide it.
- Voice uses the existing LiveKit Cloud project and server-side credentials. No secrets in frontend or repository.
- Require authenticated membership, validate origins, limit room sizes, and retain minimal room/event data.

## Approaches considered
1. Browser-only state: lowest implementation cost but no cross-device authority, secure approvals, or reliable invite rooms.
2. PostgreSQL-authoritative rooms with LiveKit for voice and authenticated REST polling for state: selected. Fits the existing stack, supports approvals, and avoids another realtime vendor. Two-second polling is the MVP tradeoff; LiveKit handles live audio.
3. Dedicated WebSocket signalling server: lower update latency but adds lifecycle and deployment complexity beyond the current architecture.

## Design
- New backend module backend/watch_party.py: schemas, URL validation, room/member tables, LiveKit token issuance, room state, proposals, unanimous votes, playback state, chat event feed, and cleanup on leave/heartbeat expiry.
- New React component src/WatchParty.jsx plus src/watch-party.css: create/join, room screen, source picker, approval dialog, synchronized player, room chat, voice controls, and CSS 3D theater.
- Add a Watch Party card/state to AnonymousChatHub in src/main.jsx, preserving text and voice.
- Register router and startup initializer in backend/main.py.
- Add backend tests for URL validation, schema validation, approval rules and room capacity edge cases.
- Include official links to Tubi, Pluto TV, Plex, ARTE, Internet Archive and YouTube; no unsupported content scraping.

## Playback and approvals
- Proposer submits an allowed YouTube URL or direct HTTPS MP4/WebM URL. Other members see explicit approve/reject actions.
- A proposal succeeds only when all other active members approve; any rejection cancels it. Expired or departed-member proposals close safely.
- Room host controls play/pause/seek. State stores source descriptor, current position, playing flag and update timestamp. Clients reconcile small drift; larger drift seeks.
- Provider limitations are shown clearly. Services that block third-party embedding are opened externally and are not represented as synchronized player sources.

## Success criteria
- Existing Anonim text and voice still render.
- Authenticated users can create/join/leave invite rooms, see current members, and request a title/source.
- Other members receive a visible approval prompt; approval/rejection rules are enforced server-side.
- Supported sources display in player; playback state is shared.
- CSS 3D room responds on narrow screens and reduced-motion settings.
- Tests and frontend production build pass; Render deployment is verified through deployment status and service logs.