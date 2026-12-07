# Changelog

## 5.0.0

- **Breaking:** Require Node.js 22.13 or later (declared via `engines`); Node.js 20 is no longer supported or tested
- Upgrade `cross-spawn` to v8 (ES module, named exports)
- Upgrade `commander` to 15.1
- Replace `@cypress/request` with native `fetch` for updating the Sauce job status
- **Breaking:** saucie no longer installs a global `unhandledRejection` handler that logged and swallowed rejections
- **Breaking:** `connect.waitForApiReadiness(opts, { maxRetries, interval, signal, fetch })` now returns a promise instead of taking a callback
- Download Sauce Connect and call the Sauce Labs tunnels API with `fetch`; stop readiness polling once `connect()` has failed
- **Breaking:** promise-only API: `saucie(options)` / `saucie.launch(options)` no longer accept a callback, and the tunnel's `close()` returns a promise instead of taking a callback. `close()` resolves immediately if Sauce Connect has already exited
- **Breaking:** add an `exports` map; only `saucie` and `saucie/package.json` can be imported, not internal files such as `saucie/lib/connect`
- **Breaking:** `connect.prepareScBinary()` test overrides are renamed to `ensureScBinary` / `stopExistingTunnels`
- Fix the QUnit reporter leaking a global `passed` variable into the page under test
- Modernize the code base (`const`/`let`, `async`/`await`) and lint it with ESLint
- Publish only `lib/` (plus README and package.json) to npm
- Upgrade dev dependencies: `mocha` 12, `chai` 6.3

## 4.0.2

- Default `tunnelIdentifier` to `$GITHUB_RUN_ID`, falling back to `'saucie'` when unset
- Add opt-in `connect()` options for CI hook usage: `detached`, `waitForApiReady`, `pidfile`, `apiReadyMaxRetries`, and `apiReadyInterval`
- Poll Sauce Labs REST API for tunnel `is_ready` when `waitForApiReady` is enabled
- Write Sauce Connect pid to `pidfile` after local and API readiness checks pass
- Preserve the Sauce Connect binary path through the tunnel cleanup step before spawn
- Harden `disconnect()`: fix probe interval cleanup, handle missing/stale pid files, remove pid file on success
