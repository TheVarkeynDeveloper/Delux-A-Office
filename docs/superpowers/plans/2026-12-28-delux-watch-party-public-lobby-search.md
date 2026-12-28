# Implementation Plan — Watch Party Public Lobby and Video Search

- [x] Inspect current room API, schema, frontend, tests, and CI.
- [x] Create an isolated feature branch from the live foundation branch.
- [x] Implement private-by-default room visibility and authenticated owner visibility updates.
- [x] Add a public-only active-room listing with capacity and heartbeat filtering.
- [x] Add rate-limited YouTube title search that returns metadata only.
- [x] Build a responsive public lobby with visibility selection and public room join cards.
- [x] Add automatic title search and manual-link input modes.
- [x] Remove source/provider listing cards from the lobby.
- [x] Add fullscreen playback control and redesign the cinema/lobby styles.
- [x] Add unit coverage for room visibility contracts and search-result normalization.
- [ ] Run CI and address any failures.
- [ ] Review the changed code for security, privacy, and regression issues.
- [ ] Merge the feature branch and verify Render deployments.
- [ ] Perform authenticated two-user end-to-end room/search/playback testing (requires separate signed-in browser sessions).
