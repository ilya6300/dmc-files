# Security Summary

**Reviewed Files**: 19
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| OAuth State Validation Bypass | `src/stores/AuthStore.ts` | 280 | Callback validation only compared `expectedState` and `returnedState` when both were truthy, allowing attackers to bypass checks by omitting `state` or initiating login without a matching browser session. | High | Fixed | Required `returnedState` to be present and strictly equal to the stored `expectedState` whenever `sessionStorage` is accessible. |
| Token & Ticket Exposure in URL History | `src/stores/AuthStore.ts` | 146 | One-time `ticket`, `code`, and `state` query parameters remained in the browser address bar when token exchange failed. | Medium | Fixed | Cleared callback query parameters via `window.history.replaceState` immediately after reading them, and added an idempotency guard on `bootstrapSession`. |
| Bearer Token Cross-Origin Leakage | `src/api/client.ts` | 89 | Any `http`/`https` URL passed to `apiClient.request` automatically received the `Authorization: Bearer` header. | Medium | Fixed | Added `resolveSafeApiUrl` to restrict schemes to `http`/`https`, reject protocol-relative `//` URLs, and attach `Authorization` only when the target matches `API_ORIGIN`. |
| Unfiltered Server Error Details | `src/api/client.ts` | 170 | Raw JSON `detail`/`message`/`error` fields from `5xx` responses could be surfaced directly to the UI. | Medium | Fixed | Restricted detail parsing to expected `4xx` validation statuses (`400`, `404`, `409`, `422`), stripped control characters, capped length, and returned a generic message for `5xx`. |
| Stale Refresh Token After Cross-Tab Logout | `src/api/tokenVault.ts` | 61 | `RefreshTokenVault.get()` returned `result ?? this.fallbackToken`, reviving an in-memory fallback token in another tab after IndexedDB was cleared. | Medium | Fixed | Synchronized `this.fallbackToken` with the authoritative IndexedDB read result and ensured database handles always close in `finally`. |
| Unsanitized Download Filename | `src/stores/FilesStore.ts` | 344 | Server-provided `file.name` was assigned directly to `anchor.download` without stripping path separators or control characters. | Low | Fixed | Sanitized `file.name` by replacing `/`, `\`, and control characters with `_` before triggering the blob download. |
| Orphaned Duplicate Files With Token Logging | `src/stores/AuthStore-1.ts` | — | Unreferenced duplicate files included `console.log` statements outputting `accessToken`, weak `Math.random()` helpers, and broken `axios` imports failing type checks. | Low | Fixed | Removed all 26 unreferenced duplicate and unused legacy files while preserving the active application intact. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Access Token Isolation | `src/stores/AuthStore.ts` | Short-lived `accessToken` is held strictly in JS memory (MobX store) and never written to `localStorage`, `sessionStorage`, or IndexedDB. |
| OAuth State Entropy | `src/stores/AuthStore.ts` | Generates 12-character `state` tokens using `crypto.getRandomValues()` with rejection sampling to eliminate modulo bias. |
| Safe Rendering & XSS Prevention | `src/views/NewsView.tsx` | All news titles, article bodies, filenames, and activity log fields use standard React JSX text bindings with zero raw HTML injection. |
| Policy-Compliant 403 / 503 Handling | `src/api/client.ts` | `403` and `503` responses return fixed neutral messages without exposing backend check reasons or internal details. |
| Dependency Supply Chain | `package.json` | Audited 263 packages with `bun audit` and confirmed zero known vulnerabilities. |

---

## PoC Verification

### OAuth State CSRF & Stripped-State Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing / Bypassable OAuth State Validation |
| Impact | High |
| Affected File | `src/stores/AuthStore.ts:280` |
| Test Scenario | Redirecting a user to `/oauth/callback?code=attacker_auth_code` without a `state` parameter, or with a mismatched/unsolicited `state=forged`. |

#### How It Was Fixed
`handleOAuthCallback` now tracks whether `sessionStorage` is accessible and rejects any callback where `returnedState` is missing or does not strictly match the single-use `expectedState` generated in `loginWithBitrix()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Browser loads `/oauth/callback?code=attacker_auth_code` and `performBootstrap()` (`src/stores/AuthStore.ts:156`) immediately strips `code` and `state` from the URL bar and calls `handleOAuthCallback(code, null)`. | Sensitive params removed from URL |
| 2 | `handleOAuthCallback` retrieves and clears `expectedState` from `sessionStorage` (`src/stores/AuthStore.ts:274-275`). | `storageAvailable` is `true` |
| 3 | Validation guard (`src/stores/AuthStore.ts:280-290`) evaluates `!returnedState \|\| (storageAvailable && (!expectedState \|\| expectedState !== returnedState))`. | Condition evaluates to `true` |
| 4 | Execution enters the rejection branch, clears `accessToken`, sets `authError`, and returns `false` before `fetch(OAUTH_CALLBACK_ENDPOINT)` is ever called. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither stripped-`state` callbacks nor unsolicited Login CSRF redirects can reach the OAuth callback exchange endpoint when `sessionStorage` is active.

---

### Cross-Origin Bearer Token Exfiltration Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unrestricted Token Attachment on Absolute URLs |
| Impact | Medium |
| Affected File | `src/api/client.ts:86-92` |
| Test Scenario | Calling `apiClient.request('https://evil.example/collect')` or `apiClient.request('//evil.example/collect')` while signed in. |

#### How It Was Fixed
Added `resolveSafeApiUrl()` (`src/api/client.ts:41-62`) to reject protocol-relative `//` URLs and non-HTTP(S) schemes, and compare any absolute URL's origin against `API_ORIGIN` before attaching the `Authorization` header.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `apiClient.request('https://evil.example/collect')` invokes `resolveSafeApiUrl(path)` (`src/api/client.ts:86`). | Parses URL with `new URL(path)` |
| 2 | `parsed.origin === API_ORIGIN` evaluates to `false` (`'https://evil.example'` !== `'https://exchange.dmc-mact.ru'`). | `sameOrigin` is `false` |
| 3 | Line `89` evaluates `sameOrigin ? this.delegate?.getAccessToken() : null`, omitting the `Authorization` header. For `//evil.example`, line `43` throws `ApiError(400)`. | **Handled Safely** |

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
`RefreshTokenVault.get()` now updates `this.fallbackToken = result` and returns `result` directly whenever the IndexedDB read succeeds, using `this.fallbackToken` only inside the `catch` fallback when IndexedDB is unavailable.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tab A calls `refreshTokenVault.get()` (`src/api/tokenVault.ts:50`). | Opens IndexedDB `dmc_exchange_vault` |
| 2 | Read transaction succeeds with `req.result === undefined`, resolving `result` as `null` (`src/api/tokenVault.ts:58`). | Authoritative `null` received |
| 3 | Line `62` overwrites `this.fallbackToken = null` and line `63` returns `null` without falling back to the stale in-memory token. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Logging out in one tab prevents stale in-memory fallback tokens from reviving the session in another tab.
