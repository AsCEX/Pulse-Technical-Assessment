# Phase 1
- Initial Github Push
    - GitHub rejected the original push because `.env.example` contained a Mapbox secret token in commit.
    - To solve it, removed the `pk.` in the `NEXT_PUBLIC_MAPBOX_TOKEN` 

- `Enter Pulse` Internal Server Error
    - Clicking the `Enter Pulse` button it request to the `/api/join` endpoint and it returns Internal Server Error 500
    - It returned 500 because the generated Prisma Client was missing.
    - I added a `predev` script in the package.json to run the `prisma generate` before the `next dev`.