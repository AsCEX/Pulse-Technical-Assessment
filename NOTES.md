# Phase 1
- Initial Github Push
    - GitHub rejected the original push because `.env.example` contained a Mapbox secret token in commit.
    - To solve it, removed the `pk.` in the `NEXT_PUBLIC_MAPBOX_TOKEN` 

- `Enter Pulse` Internal Server Error
    - Clicking the `Enter Pulse` button it request to the `/api/join` endpoint and it returns Internal Server Error 500
    - It returned 500 because the generated Prisma Client was missing. Running `prisma generate` will solve this.
    - I added a `predev` script in the package.json to run the `prisma generate` before the `next dev`.

- Private Chat box stays `connecting...` until it disconnects
    - Fixed a WebRTC handshake bug that could leave Private Chat stuck on Connecting… after an invitation was accepted.
    - Fixed a message-format mismatch that could prevent chat messages from reaching the other user.
    - Added clearer timeout and error messages, and reset both users’ availability after a failed connection so they can retry.

# Phase 2
- Generate a electric lavender themed Globe and Galaxy using AI (chatGPT)
- Added a site header branding and full page hero banner
- added particle effect on the globe
- Moved the Mapbox globe into a dedicated panel to make room for session controls and clearer status information.
- added `Recenter` and `Go offline` buttons and Live Now card showing online users
- Improved the chat box in the desktop view, the `end video` button is now visible.

# Phase 3
- **P0 · Fixed** — Public map identifiers previously served as API credentials. Pulse now issues a separate anonymous bearer credential at join and stores only its hash. Poll, signal, and leave authenticate the caller. The client keeps the credential in memory.
- **P0 · Fixed** — The server now verifies invitation direction and expiry, requires an accepted connection for WebRTC signaling, and updates both participants together. Polling drains a private mailbox once, even when requests overlap.
- **P1 · Fixed in the API** — Requests have byte limits, signaling payloads are validated by type, and the API caps peer and mailbox results and throttles invitations and frequent polls. The browser offsets coordinates before contacting the API so the server receives approximate locations.
- **P1 · Before launch** — Configure shared edge rate limits for anonymous joins and API traffic, and monitor rate-limit responses and database load. Schedule database cleanup if expired records must be removed during periods without traffic. Keep bearer headers, locations, and signaling contents out of logs.
- **P1 · Deployment and acceptance** — Apply `npx prisma migrate deploy` before deploying the matching frontend and API. Guests from the old build will need to reload and rejoin. Verify a complete chat and video call with two browser profiles. Direct WebRTC can reveal network information to the connected peer.


# Phase 4
- Avatar setup: Enter the globe opens a dialog where you can pick an animal, choose a border color, and add an optional public status. Your avatar and status bubble appear on the map when you go live.
- Private chat: You can minimize and reopen the conversation without losing your draft. The Open chat button shows unread messages.
- API security: Added anonymous session credentials, server-side checks for invitations and signaling, and request limits. Location coordinates are now offset before they leave the browser.
    - The header shows the other person’s map avatar and border color.
    - Video and End Chat use icon buttons, and Fullscreen sits beside Minimize.
    - Each message, including GIF stickers, shows the sender’s avatar and a local-time timestamp.