# Cloudflare Pages deployment

- Verified login: alshayeksa@gmail.com
- Account: df48308e0348751b70b2ff4aae28a833
- Platform: Cloudflare Pages (static assets, no Functions)
- Project: labeeb
- Production branch: main
- Public URL: https://labeeb-4ry.pages.dev
- Deployment: d6348cef (2026-12-16, Windows and notarized macOS 0.1.57 downloads)
- Deployment URL: https://d6348cef.labeeb-4ry.pages.dev
- Website source: 02c2dd737bf596bc4421d4c1ebd8ebdb305b1a43
- Previous deployment: 6f2ee24c-7c40-40ec-875a-cdd1e5dd9f82
- Custom domain: https://labeeb.alshaye.ai (live)

macOS installers are served from `/downloads/`. Copy the signed, notarized DMGs
from the "Signed macOS release" workflow artifacts into `labeeb-wbsite/downloads/`
before `node build.mjs` (the build fails if they are missing). They are git-ignored
and must stay under Cloudflare Pages' 25 MiB per-file limit. Update `MAC_VERSION`
in `build.mjs` for a new release.

The direct Windows installer is also served from `/downloads/`. Copy the verified
`Labeeb-<version>-Windows-x64-setup.exe` from `artifacts/` and update
`WINDOWS_VERSION` in `build.mjs`. The website labels this installer as unsigned;
keep the existing Microsoft Store product link separate. Generating the MSIX
does not upload or publish it to the Store.

Release 0.1.57 was verified on the public custom domain in Arabic and English.
All three downloads were saved through a browser from the production links, and
their SHA-256 values matched the build artifacts. Existing Microsoft Store and
language-specific iPhone App Store links were preserved. See
`../docs/verification/website-0.1.57.md` for the complete record.

Before deployment, verify both DMGs came from the successful signed/notarized
workflow for the release source commit, compare their SHA-256 values against the
workflow files, and verify all download files remain below 25 MiB. Do not publish
new download links until their corresponding files are present and verified.

Required DNS record in alshaye.ai:

| Type | Name | Target |
| --- | --- | --- |
| CNAME | labeeb | labeeb-4ry.pages.dev |

Wrangler OAuth can deploy Pages and associate the custom domain, but DNS record access returned HTTP 403. No existing DNS records were modified.

Deploy subsequent updates with the verified account:

```powershell
$env:CLOUDFLARE_ACCOUNT_ID='df48308e0348751b70b2ff4aae28a833'
node build.mjs
npx.cmd wrangler pages deploy dist --project-name labeeb --branch main --commit-dirty=true
```

Do not use `wrangler deploy`; this is a Pages project.
