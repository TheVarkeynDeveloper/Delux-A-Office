# Delux Watch Party — Public Lobby and Smart Video Search

Date: 2026-12-28

## Intent

Make Watch Party easier to discover and use without weakening room privacy or replacing the existing synchronized playback, member approval, LiveKit voice, and chat systems.

## User-visible behavior

- Creating a room offers **Public** or **Private** visibility.
- New rooms default to Private; existing rooms are migrated as Private.
- Public rooms appear in a live lobby list with host alias, occupancy, and current film status. Full, closed, empty, stale, and private rooms are not listed.
- Private rooms remain joinable by invite code but are never returned by public discovery.
- The host controls room visibility; changes are authenticated and persisted.
- A video-name search runs automatically while typing (debounced), returns selectable YouTube results with title, channel, duration, and thumbnail, then proposes the selected video to the room for member approval.
- A separate manual-link mode remains available for supported HTTPS YouTube and direct MP4/WebM sources.
- Provider/source website cards are removed from the lobby.
- A fullscreen control expands the theatre player.
- Existing LiveKit voice, chat, synchronized controls, voting, and 3D seating remain.

## Approaches considered

1. **Add discovery and search to the existing Watch Party code.** This would concentrate unrelated features in an already large module and make privacy/search changes harder to isolate.
2. **Add a small discovery/search router and a new frontend screen (chosen).** This keeps the established playback API intact, adds an idempotent schema migration and focused endpoints, and allows the UI to be redesigned without changing the old component's playback logic.
3. **Require a YouTube Data API key.** This offers a supported structured API, but requires account configuration and quota management. The chosen first iteration uses yt-dlp's flat metadata search without downloading media, to avoid requiring a new secret. Search availability can still change when YouTube changes its interface.

## Security and compatibility

- Server-side room visibility checks are authoritative.
- Legacy rooms are private by default; there is no accidental public exposure during migration.
- The public listing endpoint selects only public rooms with active members and free capacity.
- Video search returns metadata only. It does not download, proxy, or re-host videos.
- Search is authenticated, debounced in the frontend, rate-limited per user in the backend, and briefly cached.
- Existing media URL validation, ownership checks, room voting, cookie authentication, and origin validation continue to apply.
- The user must confirm that they have the right to share/watch the chosen content.
- DRM and subscription restrictions are not bypassed.

## Implementation choices

- New backend module: `backend/watch_party_discovery.py`.
- Existing room table receives a `visibility` column with a private default and constraint.
- Room creation persists visibility in the original create request.
- New frontend: `src/WatchPartyV2.jsx` and `src/watch-party-v2.css`; it reuses the established theatre styles and player behavior.
- The active app route lazy-loads the new screen.
- CI runs frontend build, backend compileall, and unit tests.

## Non-goals

No new streaming relay, file hosting, DRM bypass, subscription circumvention, or background video downloading.
