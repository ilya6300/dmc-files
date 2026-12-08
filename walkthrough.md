# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| OAuth State Validation Bypass | `src/stores/AuthStore.ts` | 270 | Callback validation did not strictly enforce `returnedState` presence and equality against the stored `expectedState`. | High | Fixed | Required `returnedState` to be non-empty and strictly equal to `expectedState` whenever `sessionStorage` is accessible before calling `oauth/callback`. |
| Token & Ticket Exposure in URL History | `src/stores/AuthStore.ts` | 172 | One-time `ticket`, `code`, and `state` query parameters remained in the browser address bar when token exchange failed or repeated on re-render. | Medium | Fixed | Scrubbed callback parameters via `window.history.replaceState` using `import.meta.env.BASE_URL` immediately in `performBootstrap`, guarded by `bootstrapPromise`. |
| Access Token Console Logging | `src/stores/AuthStore.ts` | — | Debug `console.log` calls output sensitive session state including `this.accessToken` during auth and logout flows. | Medium | Fixed | Removed all debug `console.log` statements from `AuthStore` and validated positive finite `expires_in` lifetimes. |
| Bearer Token Cross-Origin Leakage | `src/api/client.ts` | 84 | Any `http`/`https` URL or protocol-relative `//` URL passed to `apiClient.request` could receive the `Authorization: Bearer` header. | Medium | Fixed | Added `isSafeSameOriginPath` to reject `//` URLs and non-HTTP(S) schemes, attaching `Authorization` only when an absolute URL matches the active Axios client's `baseURL` origin. |
| Unfiltered Server Error Details | `src/api/client.ts` | 187 | Raw JSON `detail`/`message`/`error` fields from `5xx` responses could be surfaced directly to the UI. | Medium | Fixed | Returned generic error text on `>= 500`, parsed JSON details only for `400`, `404`, `409`, and `422` (supporting `Blob` and `string` payloads), stripped control characters, and capped length at 300 chars. |
| Stale Refresh Token After Cross-Tab Logout | `src/api/tokenVault.ts` | 61 | `RefreshTokenVault.get()` returned `result ?? this.fallbackToken`, reviving an in-memory fallback token in another tab after IndexedDB was cleared. | Medium | Fixed | Synchronized `this.fallbackToken` with the authoritative IndexedDB read result and ensured database handles always close in `finally`. |
| Unsanitized Download Filename & Weak Random Helper | `src/stores/FilesStore.ts`, `src/stores/appState.ts` | 380, 19 | Server-provided `file.name` was passed directly to `anchor.download`, and `appState.r()` used `Math.random()`. | Low | Fixed | Sanitized `file.name` by stripping path separators and control characters, and replaced `Math.random()` in `appState.r()` with `crypto.getRandomValues()`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Access Token Isolation | `src/stores/AuthStore.ts` | Short-lived `accessToken` is held strictly in JS memory (MobX store) and never written to `localStorage`, `sessionStorage`, or IndexedDB. |
| OAuth State Entropy | `src/stores/AuthStore.ts` | `generateOAuthState()` generates 12-character `state` tokens using `crypto.getRandomValues()` with rejection sampling to eliminate modulo bias. |
| Safe Rendering & XSS Prevention | `src/views/NewsView.tsx` | All news titles, article bodies, filenames, and activity log fields use standard React JSX text bindings with zero `dangerouslySetInnerHTML`. |
| Policy-Compliant 403 / 503 Handling | `src/api/client.ts` | `403` and `503` responses return fixed neutral messages without exposing backend check reasons or internal details. |
| CI/CD Runner Compatibility & Supply Chain | `.github/workflows/deploy.yml`, `package.json` | Updated GitHub Actions workflow to Node 24-compatible action versions (`checkout@v6`, `configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`), added `bun run lint` before build, and confirmed zero known vulnerabilities via `bun audit`. |

---

## PoC Verification

### OAuth State CSRF & Stripped-State Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing / Bypassable OAuth State Validation |
| Impact | High |
| Affected File | `src/stores/AuthStore.ts:270-281` |
| Test Scenario | Redirecting a user to `/oauth/callback?code=attacker_auth_code` without a `state` parameter, or with a mismatched/unsolicited `state=forged`. |

#### How It Was Fixed
`handleOAuthCallback` retrieves and immediately deletes the single-use `expectedState` from `sessionStorage`, rejecting any callback where `returnedState` is missing or mismatches `expectedState` when `sessionStorage` is accessible.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser loads `/oauth/callback?code=attacker_auth_code` and `performBootstrap()` (`src/stores/AuthStore.ts:180-185`) scrubs query params via `window.history.replaceState` and calls `handleOAuthCallback(code, null)`. | Sensitive params removed from URL |
| 2 | `handleOAuthCallback` retrieves and removes `expectedState` from `sessionStorage` (`src/stores/AuthStore.ts:263-268`). | `storageAvailable` is `true` |
| 3 | Guard (`src/stores/AuthStore.ts:270-273`) evaluates `!returnedState \|\| (storageAvailable && (!expectedState \|\| expectedState !== returnedState))`. | Condition evaluates to `true` |
| 4 | Execution enters lines `274-280`, clears `accessToken`, sets `authError`, and returns `false` before `apiClient.request("oauth/callback?...")` is ever called. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither stripped-`state` callbacks nor unsolicited Login CSRF redirects can reach the OAuth callback exchange endpoint when `sessionStorage` is active.

---

### Cross-Origin Bearer Token Exfiltration Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unrestricted Token Attachment on Absolute URLs |
| Impact | Medium |
| Affected File | `src/api/client.ts:39-55, 84-90` |
| Test Scenario | Calling `apiClient.request('https://evil.example/collect')` or `apiClient.request('//evil.example/collect')` while signed in. |

#### How It Was Fixed
Added `isSafeSameOriginPath(path, activeClient)` (`src/api/client.ts:39-55`) to reject protocol-relative `//` URLs and non-HTTP(S) schemes, and compare any absolute URL's origin against `activeClient.defaults.baseURL` before attaching the `Authorization` header.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `apiClient.request('https://evil.example/collect')` invokes `isSafeSameOriginPath(path, activeClient)` (`src/api/client.ts:84`). | Parses URL and checks protocol/origin |
| 2 | `parsed.origin === new URL(baseUrl).origin` evaluates to `false` (`'https://evil.example'` !== `'https://exchange.dmc-mact.ru'`). | `sameOrigin` is `false` |
| 3 | Line `87` evaluates `sameOrigin ? this.delegate?.getAccessToken() : null`, omitting the `Authorization` header. For `//evil.example`, line `41` throws `ApiError(400)`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Bearer access tokens are only transmitted to the configured corporate API origin.

---

### Cross-Tab Logout Refresh Token Revival

#### Summary
| Field | Value |
|---|---|
| Issue Type | Stale In-Memory Fallback After IndexedDB Clear |
| Impact | Medium |
| Affected File | `src/api/tokenVault.ts:61-63` |
| Test Scenario | Tab A holds `fallbackToken` in memory, Tab B signs out and deletes `refresh_token` from IndexedDB, then Tab A calls `refreshTokenVault.get()`. |

#### How It Was Fixed
`RefreshTokenVault.get()` updates `this.fallbackToken = result` and returns `result` directly whenever the IndexedDB read succeeds, using `this.fallbackToken` only inside the `catch` block when IndexedDB is unavailable.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tab A calls `refreshTokenVault.get()` (`src/api/tokenVault.ts:50`). | Opens IndexedDB `dmc_exchange_vault` |
| 2 | Read transaction succeeds with `req.result === undefined`, resolving `result` as `null` (`src/api/tokenVault.ts:58`). | Authoritative `null` received |
| 3 | Line `62` sets `this.fallbackToken = null` and line `63` returns `null` without falling back to the stale in-memory token. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Logging out in one tab prevents stale in-memory fallback tokens from reviving the session in another tab.
