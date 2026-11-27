# Phase 1
- Initial Github Push
    - GitHub rejected the original push because `.env.example` contained a Mapbox secret token in commit.
    - To solve it, removed the `pk.` in the `NEXT_PUBLIC_MAPBOX_TOKEN` 

- `Enter Pulse` Internal Server Error
    - Clicking the `Enter Pulse` button it request to the `/api/join` endpoint and it returns Internal Server Error 500
    - It returned 500 because the generated Prisma Client was missing. Running `prisma generate` will solve this.
    - I added a `predev` script in the package.json to run the `prisma generate` before the `next dev`.


# Phase 2
- Generate a electric lavender themed Globe and Galaxy using AI (chatGPT)
- Added a site header branding and full page hero banner
- added particle effect on the globe
- Moved the Mapbox globe into a dedicated panel to make room for session controls and clearer status information.
- added `Recenter` and `Go offline` buttons and Live Now card showing online users


