# Changelog

All notable changes to this project are recorded here, in the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) layout.

## Unreleased

### Added

- `lib/` modules for configuration, security headers, cache policy, and the access log.
- `LOG_FORMAT` (`combined` or `json`), `LOG_HEALTH_CHECKS`, `KEEP_ALIVE_TIMEOUT_MS`,
  `HEADERS_TIMEOUT_MS`, and `SHUTDOWN_GRACE_MS`, all parsed strictly. The JSON format escapes C1
  control characters and line separators.
- A `503` `DRAINING` health answer during shutdown. Every response sent while draining closes its
  connection, and idle connections are swept every 100 ms so that a long keep-alive timeout does
  not delay the exit.
- An integrity manifest written by `precompress`, and the build id in the startup log.
- `check-csp`, a lint of the HTML in `dist/` against the Content-Security-Policy. It runs in linear
  time, reports a start tag it cannot parse, and reads comments as a browser does.
- A `Permissions-Policy` header, and `/.well-known/` served without compressed variants.
- Container, release, and OpenSSF Scorecard workflows, and a locked-down Docker run.
- Architecture, threat model, runbook, and decision records under `docs/`, and `AGENTS.md` as the
  shared guidance for coding agents.
- Contributing guide, code owners, a pull request template, and issue forms.
- Claude Code guard hooks for the repository's PM2, Python, scratch file, test and typography
  rules, plus hooks that run the tests after a core edit and remind about mirror files.
- Python linter settings under `.github/linters/`, all with a 100 character limit.

### Changed

- `PORT` and `VERIFY_DIST_ON_START` are parsed strictly: a value that is not accepted stops the
  server at startup instead of falling back.
- HTML is served with `Cache-Control: no-cache`, hex-hashed files are `immutable`, and a response
  with no policy of its own is `no-cache`.
- `verify-dist` fails when there is no manifest, and on a symlink or a stray dot entry.
- `prepare-dist` runs `precompress`, `verify-dist`, and `check-csp`, and fails on any CSP finding.
- Any method other than GET and HEAD answers 405 with `Allow: GET, HEAD`.
- PM2 moved to the root `package.json`, and the Docker image no longer contains it.
- `CLAUDE.md` and `GEMINI.md` import `AGENTS.md`.
- Dependencies updated, with their declared minimums raised to match: `ejs` 7.0.2 and
  `supertest` 7.3.2. Transitive packages were refreshed in the lockfile, among them `qs` 6.17.2
  and `router` 2.3.0.
- `packageManager` pins npm 11.21.3.
- Every `github/codeql-action` step is at v4.39.7. A test now requires actions from one repository
  to share a commit, and Dependabot updates the `codeql-action` and `osv-scanner-action` families
  in one pull request each.
- `google/osv-scanner-action` is at v2.8.0.
- The Trivy image in `container.yml` is pinned to 0.77.0 by digest.
- The EditorConfig exemption for `package.json` now matches the file (found by super-linter).
- A root `.njsscan` makes njsscan skip the test directory, where its rules timed out on different
  files in local runs, and the fixtures that wrote the content `secret` are renamed `outside.txt`.

### Fixed

- Error pages no longer carry the headers of the file that failed (`Content-Encoding`,
  `Content-Type`, `ETag`, `Last-Modified`, `Accept-Ranges`, `Content-Range`).
- A dangling symlink in `dist/` no longer stops the server at startup. The plain files are served,
  without compressed variants, and a warning names the problem.
- `precompress` no longer writes through a symlink, including one in the manifest's place, and it
  rewrites a variant that no longer matches its source, so `prepare-dist` can recover.
- `check-csp` no longer takes a `<!--` inside a script, a style, or an attribute value for a
  comment, which hid the markup after it. It also checks a video `poster`, a `<source srcset>`,
  and an image input against `img-src`.
- A relative directory given to a `dist/` script through `npm run` is read from the directory the
  command was typed in.
- The greeting workflow passes the input names that `actions/first-interaction` declares.
- A percent-encoded file extension (`app.abc123%2Ejs`) no longer answers with
  `Content-Type: false` next to the immutable cache policy: such a request is served without a
  compressed variant, so the type comes from the real file name.
- The 400 that a path with a bad escape gets is now `Cache-Control: no-store`, like every other
  error page.

### Security

- Every GitHub Actions `uses:` and every registry image in a `run:` script is pinned by SHA or
  digest, and every job that runs on a runner has a timeout.
- The PM2 reload environment and the shutdown window are checked by tests.
- The Claude Code guard hooks parse commands in `.claude/lib/command_guard.py` instead of
  matching text: they now catch `git commit`, `rm`, and destructive git commands behind `;`
  without spaces, `bash -c`, `eval`, `$(...)`, `sudo`, `git -C`, `-uf`-style flags, and a
  preceding `cd`, and they fail closed when `python3` is missing or the payload is not JSON.
  `block-hook-edit.sh` also protects `.claude/lib/`, `settings.local.json`, and mixed-case paths.
- `release.yml` refuses a tag whose commit is not on `main`, and does not use the npm cache
  (`package-manager-cache: false`) in the job that holds a write token.
- The docs run PM2 with `npx --no-install`, and the Docker example adds
  `--security-opt=no-new-privileges`, as the container workflow does.
- `pm2` is raised to 7.1.4, which pins `ws` 8.23.1 and fixes GHSA-37g9-w4hg-h9qr (a memory
  exhaustion DoS in `ws`) that `npm audit` reported against `pm2` 7.0.0 to 7.1.3.
- `helmet` is raised to 9.0.0. Its breaking changes do not touch the default options used here,
  and the response header snapshot is unchanged.
- The root `package.json` overrides `semver` to `^7.8.6` for GHSA-rfgr-cjwv-66j6 (a ReDoS in
  range parsing) that `npm audit` reported through `pm2`.
- The base image is pinned by digest (Node 26.15.1, Debian 13.8), and the image no longer contains
  npm or npx (the final stage removes them, along with the findings in npm's bundled `tar`). A
  local Trivy 0.77.0 scan reports no fixable HIGH or CRITICAL finding.
- The issue summary workflow runs only for the owner, members, and collaborators, so an outside
  reporter cannot steer the model that holds `issues: write`.

## See also

- [README](README.md) for the settings, and [AGENTS.md](AGENTS.md) for the invariants.
