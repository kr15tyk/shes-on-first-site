# Release 2A local review · 2026-12-20

[Preview the site](http://127.0.0.1:4192/) on this computer. The temporary Apache preview uses PHP for the active release and disables the independent live game strip. Canonical URLs and Markdown source links still point to shesonfirst.com. The existing site/dist directory remains on Release 1 for monitoring.

## Suggested review

- Open [Hyeonah Kim](http://127.0.0.1:4192/inaugural-60/hyeonah-kim) and follow Alli Schroder under Boston teammates. Compare the title and breadcrumb on the statistics page with the published biography. The three links rotate through the same inaugural roster in roster order.
- Compare [the roster](http://127.0.0.1:4192/inaugural-60) with its [four Markdown tables](http://127.0.0.1:4192/markdown/inaugural-60.md). Review the [reader index](http://127.0.0.1:4192/llms.txt) and [project notes](http://127.0.0.1:4192/markdown/blog.md).
- Review [the leaderboards](http://127.0.0.1:4192/leaders) and [schedule](http://127.0.0.1:4192/schedule). Game and ranking markup is embedded in the same main content as the visible numbers so an update switches them together.
- [The sitemap](http://127.0.0.1:4192/sitemap.xml) starts with known reporting, publication or statistical coverage dates. Five pages omit dates with no reliable timestamp. Later substantive changes use the snapshot check date. Polling time and digest alone are ignored. The installer derives the map from trusted local URLs and swaps it with the other files.
- Direct requests for numbered routes and trailing slash aliases redirect to canonical URLs. The unpublished first-month draft returns 404. Private review files stay out of the public build. Search remains enabled and AI training remains disallowed.

## Local verification

The clean build passed TypeScript, 49 Node tests, both PHP suites and 393 HTTP requests. All 75 pages had distinct titles and descriptions. Checks covered 60 players, 1,227 displayed values, 40 leaderboard rows, 40 games, the same snapshot across formats, and activation with symlinks disabled. A simulated correction, rollback, restoration, malformed bundles, stale data and repair were exercised locally.

Snapshot SHA-256 `c7521230f119257cb55d7bc4b64f59ffc53612afa2a6394f444a6c770e09d662`.

[Build log](../../output/release2a-20261220/verified-build.log) · [Tests](../../output/release2a-20261220/verified-tests.log) · [HTTP audit](../../output/release2a-20261220/verified-http.log)

## Before an approved deployment

Rebuild from the latest verified snapshot. Use a clean source copy because duplicate numbered HTML files appeared in the first synced output directory. Do not deploy that directory. Validate the new frontend revision, sitemap, redirects, PHP reader and installer together under Hostinger LiteSpeed in isolation. Verify both live and GitHub snapshot hashes before any switch. The release bundle must match the installed templates. Recheck the next scheduled pull and run the extended HTTP audit with the --discovery option. No staging or production work has been performed for this release.
