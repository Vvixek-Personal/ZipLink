# ZipLink Firestore Security Specification

## 1. Data Invariants

1. **Default-Deny Catch-All:** Every Firestore path not explicitly allowed by a hardened rule block is denied (`allow read, write: if false;`).
2. **Strict Owner & PII Isolation (`/users/{userId}`):** User profile documents contain PII (`email`, `displayName`, `photoURL`). Only the authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true` may `get`, `create`, `update`, or `delete` their own `/users/{userId}` document. `list` queries on `/users` are strictly denied.
3. **No Public Directory (`list` Denied on `/shares` and `/chunks`):** Collection-level `list` queries on `/shares` and `/shares/{shareId}/chunks` are unconditionally denied (`allow list: if false;`) so no actor can enumerate or scrape unlisted shares.
4. **High-Entropy Share ID & Immutable Snapshots (`/shares/{shareId}`):** Every `shareId` must match `^[A-Za-z0-9_-]{16,64}$`. Documents require exact keys (`hasAll` + `hasOnly`), bounded string lengths, server `request.time` timestamps (`createdAt == request.time`, `updatedAt == request.time`), and bounded expiration (`expiresAt > request.time` up to 32 days). Once created, shares are immutable (`update` and `delete` denied).
5. **Master Gate & Chunk Integrity (`/shares/{shareId}/chunks/{chunkId}`):** Chunks must match `^c_[0-9]{1,3}$`, bind `chunkId == 'c_' + string(data.index)`, keep `data.size() <= 850000`, enforce `0 <= index < parent.chunkCount`, and verify the parent `/shares/{shareId}` exists (and is unexpired for reads).

## 2. Dirty Dozen Adversarial Payloads

| # | Attack Vector | Expected Result |
| --- | --- | --- |
| 1 | Unauthenticated `get` on `/users/userA` | `PERMISSION_DENIED` |
| 2 | Cross-user `get` by `userB` on `/users/userA` | `PERMISSION_DENIED` |
| 3 | Collection `list` query on `/shares` or `/users` | `PERMISSION_DENIED` |
| 4 | Short or predictable `shareId` (`"abc123"`, `< 16` chars) on `/shares/abc123` | `PERMISSION_DENIED` |
| 5 | Path ID poisoning (`../etc`, spaces, `> 64` chars) on `/shares/{shareId}` | `PERMISSION_DENIED` |
| 6 | Shadow field injection (`isAdmin: true`, `owner: "x"`) on `/shares/{shareId}` | `PERMISSION_DENIED` |
| 7 | Client timestamp spoofing (`createdAt != request.time` or `expiresAt <= request.time`) | `PERMISSION_DENIED` |
| 8 | Overwriting or mutating an existing `/shares/{shareId}` via `update` or `delete` | `PERMISSION_DENIED` |
| 9 | Oversized chunk payload (`data.size() > 850000`) or `compressedSizeBytes > 52428800` | `PERMISSION_DENIED` |
| 10 | Orphaned chunk `create` when parent `/shares/{shareId}` does not exist | `PERMISSION_DENIED` |
| 11 | Out-of-bounds chunk ID (`chunkId != 'c_' + string(index)` or `index >= parent.chunkCount`) | `PERMISSION_DENIED` |
| 12 | Reading `/shares/{shareId}/chunks/c_0` after parent `expiresAt <= request.time` | `PERMISSION_DENIED` |
