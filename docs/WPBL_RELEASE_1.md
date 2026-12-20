# WPBL Release 1 • 2026-12-20

The scheduled pull uses a single versioned JSON pointer for all public stats formats.

## What to review

Start at [all four leaderboards](http://127.0.0.1:4188/leaders). Each 2026 regular-season and postseason batting or pitching table has a dedicated URL, a matching Markdown file and a link back to the full listing. The home page still identifies its three OPS leaders as combined. Profiles show separate periods in static HTML and Markdown and offer an interactive period switch in the browser.

The preview uses the verified December 20 snapshot from run 50647379008. Its SHA-256 is `c7521230f119257cb55d7bc4b64f59ffc53612afa2a6394f444a6c770e09d662`. The timestamp is a source check. The most recent completed game was September 22. The preview uses loopback HTTP and disables the independent game-day strip.

## How the update works

1. The existing scheduled importer validates the new official data against the published baseline. The separate-runner timeout retry is preserved.
2. The workflow passes the exact validated JSON through `WPBL_BUILD_SNAPSHOT` to `npm run build:stats`. The build renders the homepage, schedule, leaderboard hub, four individual boards and 60 profiles. Each HTML main element and Markdown file includes the digest of the source bytes.
3. Checks compare the displayed statistics, leaderboard order, game scores, dates and JSON components. The workflow tests a simulated stolen-base correction in a temporary directory. The publisher checks the package against the validated snapshot and writes both files in a single commit on wpbl-data.
4. The CLI-only PHP updater reads one compressed bundle. It verifies the frontend version and route list, uses locally installed page shells, validates the snapshot and writes a new set of files. Only after disk verification does a same-directory rename activate the pointer file. It contains the current and previous directory names. The PHP reader uses the local route allowlist and reads this file once per request. Invalid pointers fail closed. A prior set remains available for rollback. Original build files are the initial fallback.
5. The browser shares one feed across mounted views and rechecks it every five minutes while visible and on return to a visible tab, subject to a one-minute minimum interval. Errors retain the last available data and show a notice.

## Local checks

From the site folder with dependencies installed, run `npm run build:stats`, `npm test`, `php tests/wpbl-pull.test.php` and `php tests/wpbl-live.test.php`. The normal build defaults to the checked-in snapshot. To test a different validated snapshot, set WPBL_BUILD_SNAPSHOT for the build. Never publish test fixtures.

With the local Apache preview running, `npm run verify:stats` checks all 75 sitemap URLs in HTML and both Markdown delivery modes, the JSON datasets, sitemap, resource index and snapshot stability. The regular Vite preview does not process Apache rewrites.

## Before a future approved deployment

- Confirm CLI PHP can decompress gzip and atomically replace the pointer. Confirm LiteSpeed routes HTML, Markdown and JSON through serve.php with the same X-WPBL-Release header. Test in an isolated staging directory first. Do not relax host security settings to enable these features.
- Use the exact frontend revision on the workflow and host. A changed template requires a coordinated frontend release. The automatic updater refuses to mix templates. Ensure the first build uses the latest verified production JSON.
- Back up the frontend, updater, status, and current data. Preserve private reviews and the separate game-day endpoint. Keep the existing JSON-only updater until the branch has a validated release bundle. Do not upload the whole dist directory over production.
- The first publication must include the generated routes.json, root and data-folder rewrite/header files, PHP installer, pointer.php and serve.php and matching page shells. Keep the half-hour pull schedule. Confirm the first successful pull reports 67 pages, the expected template and snapshot hash.
- After the pull, `npm run verify:stats -- https://shesonfirst.com` reads the live site and checks the updater status against the returned data. Check both CDN and origin behavior. The command is deliberately separate from the workflow that creates the bundle because Hostinger pulls it asynchronously.
- If rollback is needed, pause updates and restore the previously verified complete version and matching updater. Do not restore just one representation. Confirm the public files again before resuming.
