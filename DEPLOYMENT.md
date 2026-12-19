# Findfolio deployment

## Deployment status

The root README contains the 14 owner-approved resources. The [Findfolio Pages workflow](.github/workflows/pages.yml) includes the redesign’s static assets. The redesign is pending owner approval for publication.

The expected project URL is `https://xtditom.github.io/findfolio/`. The planned custom domain is `https://finds.ditom.me/`. Use the URL reported by the finished Pages deployment as the authoritative live address. Both address layouts use the same build because the stylesheet and script are relative to `index.html`. [GitHub Pages URL conventions](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#types-of-github-pages-sites)

## How the workflow runs

| Trigger | Build | Production deployment |
| --- | --- | --- |
| Push to `main`, the current default branch | Install, validate, test and build | Deploy the verified artifact after the build passes |
| Pull request targeting `main` | Install, validate, test and build | Skipped |
| Manual run on the default branch | Install, validate, test and build | Deploy the verified artifact after the build passes |
| Manual run on another ref | Install, validate, test and build | Skipped |

The workflow runs on GitHub-hosted Ubuntu 24.04 with Node.js 24. Official actions are pinned to full commit SHAs. The build job has only `contents: read`. The deploy job, which does not check out or build source, has only `pages: write` and `id-token: write`. Both artifact upload and deployment require a push or a manual run on the current default branch. Runs sharing the same ref are serialized, and a running deployment is allowed to finish. If the default branch is renamed, update the push and pull request branch filters and the environment branch rule. [Custom Pages workflows and deployment permissions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

The Pages artifact is the checked `dist/` directory. Run `node scripts/verify-site.js` to check the exact payload, including the favicon, the two local fonts and their licenses in `dist/assets/`. The checker uses the same static asset list as the build. The production build reads only the collection section of the root README. The optional fixture command writes separately to `preview/`. Fixture Markdown, tests, dependencies, source files and other development artifacts are excluded from the website artifact. The generated JSON is public alongside the HTML, so keep private content out of the collection.

## First publication after owner approval

1. Review the local source changes and the README collection that will become public. Run the production checks below.
2. In the repository’s **Settings → Pages**, select **GitHub Actions** as the build and deployment source. Use the workflow in this repository. [Configure the Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)
3. In **Settings → Environments**, verify or create the `github-pages` environment and restrict deployments to the `main` branch. The owner can choose whether to require a reviewer. A reviewer requirement pauses otherwise automatic deployments for approval. [Manage GitHub environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
4. Once the owner approves publishing, commit the reviewed source and workflow and land them on `main`. A push to `main` starts the workflow. To retry the current version, open **Actions → Findfolio Pages → Run workflow** and select `main`. Manual runs become available once the workflow exists on the default branch. [Run a workflow manually](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)
5. Confirm the build and deploy jobs succeeded, record the deployed commit SHA, and open the environment URL. Check the expected collection or empty state and that the local stylesheet loads. When the collection has entries, check the search controls and relative script URL, then reload with JavaScript disabled to confirm the entries remain readable.

These commands run the production build locally. Run them from a clean copy of the project with Node.js 24.

```sh
npm ci
npm run validate
npm test
npm run build
```

## Custom domain after separate approval

Leave the site on its project URL until the owner approves using `finds.ditom.me`. Verify ownership of the domain in the owner’s GitHub Pages account settings, then set `finds.ditom.me` as the repository’s Pages custom domain. At the DNS provider, point a `CNAME` for `finds.ditom.me` to `xtditom.github.io`, without `/findfolio/`. Once GitHub reports DNS is valid and a certificate is available, enable **Enforce HTTPS** and repeat the live checks at the custom domain. An Actions-based Pages site does not need a `CNAME` file in the build. [Verify a Pages domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/verifying-your-custom-domain-for-github-pages) · [Configure a Pages subdomain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site#configuring-a-subdomain)

## Rollback and recovery

- If validation, tests, the build or the artifact check fails, the deploy job is skipped. Check the logs, correct the source and let the next push to `main` rebuild.
- If an incorrect version is live, identify the last known-good deployed SHA from Actions or the `github-pages` environment. Revert the offending source changes through the normal review process and merge the revert into `main`. Verify that the resulting deployment restores the expected content. This keeps the README and the deployed site in sync and preserves Git history.
- If the workflow itself is broken, restore the working workflow alongside the source fix before merging. For a transient Pages failure with unchanged source, dispatch the workflow again on `main` after resolving the cause.
- If a later custom-domain change needs rollback, remove or repoint the Pages DNS record and remove the custom domain in the repository’s Pages settings. Then verify the project URL. [Remove a custom Pages domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site#removing-a-custom-domain)

## Verification and limits

- A temporary source copy started without `node_modules`, `dist/` or `preview/`. A clean offline `npm ci` installed all 35 locked packages on Windows with Node.js 24.22.3 and npm 11.19.1. README validation, all 21 tests and the production build passed. The build produced exactly the four expected files, and `resources.json` contained an empty array.
- Actionlint 1.7.12 accepted the workflow. A local check of both deployment conditions accepted default-branch pushes and manual runs, and rejected pull requests, tags and other branch refs. The artifact check accepted the normal build and rejected an extra development directory in a separate copy.
- Edge 159.0.4402.55 loaded the generated site on a loopback static server at both `/findfolio/` and `/`. The current empty build and a separate one-entry build passed. The latter loaded the stylesheet and script at both paths and successfully searched and reset. Development paths returned 404 in the local simulation.
- The redesign passed the local production artifact check and browser checks at a simulated project subpath. The updated workflow and redesign have not been run on GitHub Pages.
