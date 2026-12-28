# PinkBox Design Lock

## Approved Production baseline

- Approved live domain: https://mypinkbox.vercel.app
- Baseline commit: `812e0c25659d670063822521ec4be5a1859cfc82`
- Production deployment: `dpl_G2WJjqcxvaXvCMQEpYF1PnWaZdG5`
- Baseline date: 2026-12-28

The old `pinkbox-qcyhkq3qe-bhargavvora9-5434s-projects.vercel.app` URL is an immutable deployment snapshot from commit `23dbf61414596b0810910c587a478feb2fde6d22`. It is not the current live deployment. Use the custom production domain above for the current site.

## Protected design surfaces

Admin shell/sidebar, storefront global styles, homepage, account shell, shop/collection/product layouts, themes, Tailwind/PostCSS configuration, fonts/layout configuration and visual component dependencies are protected by:
- `.github/CODEOWNERS`
- `.github/workflows/design-lock.yml`

A pull request changing protected surfaces must carry the `design-approved` label and must receive the Code Owner review configured in GitHub branch protection. Feature-only changes should avoid these paths.

## Deployment safety

`vercel.json` sets `git.deploymentEnabled: false`, disabling automatic Git-triggered deployments for all branches. Preview and Production deployments must be created deliberately through the staged deployment workflow, tested, and then promoted only from the verified Production-baseline commit.

## One-time owner settings required

GitHub's connected integration can read branch/ruleset state but does not have permission to configure repository rulesets. A repository owner must enable the ruleset below in GitHub:

1. Settings → Rules → Rulesets → New branch ruleset.
2. Target branch: `seo-content-metadata-hardening-20261228`.
3. Require a pull request before merging.
4. Require Code Owner review.
5. Require these status checks: `design-lock`, `build`, `lint`.
6. Block force pushes and branch deletion.
7. Restrict bypass to the repository owner only.

Until this final owner-level ruleset is enabled, the automated Design Lock workflow reports violations but GitHub cannot enforce the check against direct pushes or merges by itself.
