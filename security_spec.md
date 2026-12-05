# ZipLink Firestore Security Specification

## 1. Data Invariants

1. **Default-Deny Catch-All:** Every Firestore path not explicitly allowed by a hardened rule block is denied (`allow read, write: if false;`).
2. **Strict Owner & PII Isolation (`/users/{userId}`):** User profile documents contain PII (`email`, `displayName`, `photoURL`). Only the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true` may `get`, `create`, `update`, or `delete` their own `/users/{userId}` document. `list` queries on `/users` are strictly denied.
3. **No Public Directory (`list` Denied on `/shares` and Subcollections):** Collection-level `list` queries on `/shares`, `/chunks`, `/meta`, and `/actions` are unconditionally denied (`allow list: if false;`) so no actor can enumerate or scrape unlisted shares or tokens.
4. **High-Entropy Share ID & Atomic Owner Metadata (`/shares/{shareId}` & `/meta/owner`):** Every `shareId` must match `^[A-Za-z0-9_-]{16,64}$`. Creation requires atomic existence of `/shares/{shareId}/meta/owner` storing a non-readable (`allow read: if false;`) SHA-256 Base64 digest (`ownerTokenHash`) of the owner editing token.
5. **Token-Verified Expiry Extension & Revocation (`/shares/{shareId}/actions/{actionId}`):** Updating a share's expiration (`expiresAt`, `expiresAtMs`, `expiryOption`, `updatedAt`, `lastActionId`) requires an atomic `writeBatch` creating an immutable write-only action document whose `hashing.sha256(ownerToken.toUtf8()).toBase64()` matches `/meta/owner.ownerTokenHash`. Immutable content fields (`name`, `kind`, `createdAt`, `chunkCount`, `salt`, `iv`, etc.) cannot be changed.
6. **Master Gate & Chunk Integrity (`/shares/{shareId}/chunks/{chunkId}`):** Chunks must match `^c_[0-9]{1,3}$`, bind `chunkId == 'c_' + string(data.index)`, keep `data.size() <= 850000`, enforce `0 <= index < parent.chunkCount`, and verify the parent `/shares/{shareId}` exists (and `expiresAt > request.time` for reads).

## 2. Dirty Dozen Adversarial Payloads

| # | Attack Vector | Expected Result |
| --- | --- | --- |
| 1 | Unauthenticated `get` on `/users/userA` | `PERMISSION_DENIED` |
| 2 | Cross-user `get` by `userB` on `/users/userA` | `PERMISSION_DENIED` |
| 3 | Collection `list` query on `/shares`, `/users`, `/meta`, or `/actions` | `PERMISSION_DENIED` |
| 4 | Short or predictable `shareId` (`"abc123"`, `< 16` chars) on `/shares/abc123` | `PERMISSION_DENIED` |
| 5 | Path ID poisoning (`../etc`, spaces, `> 64` chars) on `/shares/{shareId}` | `PERMISSION_DENIED` |
| 6 | Shadow field injection (`isAdmin: true`, `owner: "x"`) on `/shares/{shareId}` | `PERMISSION_DENIED` |
| 7 | Client timestamp spoofing (`createdAt != request.time` or `expiresAt > request.time + 32d`) | `PERMISSION_DENIED` |
| 8 | Updating `/shares/{shareId}` without a matching atomic `/actions/{actionId}` batch proof | `PERMISSION_DENIED` |
| 9 | Reading `/shares/{shareId}/meta/owner` or `/shares/{shareId}/actions/{actionId}` | `PERMISSION_DENIED` |
| 10 | Submitting wrong `ownerToken` in `/actions/{actionId}` or mutating immutable fields (`name`, `chunkCount`, `salt`) | `PERMISSION_DENIED` |
| 11 | Out-of-bounds chunk ID (`chunkId != 'c_' + string(index)` or `index >= parent.chunkCount`) | `PERMISSION_DENIED` |
| 12 | Reading `/shares/{shareId}/chunks/c_0` after parent `expiresAt <= request.time` (expired or revoked) | `PERMISSION_DENIED` |
