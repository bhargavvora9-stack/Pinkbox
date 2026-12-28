# PinkBox Design Lock

## Approved Production design baseline

- Approved live domain: https://mypinkbox.vercel.app
- Approved design commit: `b43b8d811f32a7b49bd7aaf08f04c880c681eb70`
- Production deployment: `dpl_EQCXMewVcycteoAr7kewRkUktdh6`
- Approved date: 2026-12-28

This baseline includes the restored original dark Admin shell and dark sidebar, plus the current approved PinkBox storefront. The original qcyhk-era snapshot at `23dbf61414596b0810910c587a478feb2fde6d22` is retained as a visual reference for the Admin shell only; it is not the live source and must not be deployed wholesale.

## Protected design surfaces

The approved design is owner-controlled. Changes to any of these surfaces require:
1. An explicit `design-approved` label on the pull request.
2. Code Owner approval from `@bhargavvora9-stack`.
3. Successful required checks: `design-lock`, `build`, and `lint`.

Protected surfaces include:
- Admin shell, Admin navigation, and Admin presentation styles.
- Storefront homepage, global styles, responsive styles, themes and design-system styles.
- Shop, collection, product, account, and storefront visual components.
- Layout, Tailwind/PostCSS, fonts and Next.js styling configuration.
- Package manifests and workflow/guard configuration that could weaken this lock.

The exact path matchers are maintained in `.github/CODEOWNERS` and `.github/workflows/design-lock.yml`.

## Deployment safety

`vercel.json` sets `git.deploymentEnabled: false`, disabling automatic Git-triggered deployments. Preview and Production deployments must be created deliberately. Production must use the approved Production branch and a verified commit; promote only after build and smoke checks pass.

## Required GitHub owner ruleset (not yet active)

The connected GitHub integration cannot create repository rulesets or configure branch protection. Current repository state was verified on 2026-12-28: no repository rulesets exist and the Production branch reports `protected: false`.

A repository owner must enable this one-time rule in GitHub:

1. Open Settings → Rules → Rulesets → New branch ruleset.
2. Name: `PinkBox Production Design Lock`.
3. Enforcement status: Active.
4. Target branch: `seo-content-metadata-hardening-20261228`.
5. Require a pull request before merging.
6. Require at least one approval and require Code Owner review.
7. Require status checks: `design-lock`, `build`, `lint`.
8. Block force pushes and branch deletion.
9. Do not allow routine bypass; reserve bypass for the repository owner only.

Until this ruleset is active, the workflow checks design changes in pull requests, but GitHub does not block direct pushes to the Production branch. Do not describe the repository as fully locked until the ruleset is verified as active.

Settings link: https://github.com/bhargavvora9-stack/Pinkbox/settings/rules
