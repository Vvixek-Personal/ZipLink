import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  computeExtendedExpiry,
  getLiveShareState,
  inferExpiryOption,
  LIVE_SHARES_STORAGE_KEY,
  loadLiveShares,
  mergeRemoteShareMeta,
  parseShareIdInput,
  removeLiveShareEntry,
  saveLiveShares,
  updateLiveShareOwnerToken,
  upsertLiveShare,
} from "../src/lib/liveShares";
import type { CloudShareRecord, LiveShareEntry } from "../src/types";

const DAY_MS = 86_400_000;

function makeRecord(overrides: Partial<CloudShareRecord> = {}): CloudShareRecord {
  const now = 1_750_000_000_000;
  return {
    shareId: "AbCdEfGhIjKlMnOpQrStUvWx",
    name: "project.zip",
    kind: "archive",
    createdAtMs: now,
    updatedAtMs: now,
    expiresAtMs: now + 7 * DAY_MS,
    expiryOption: "7d",
    fileCount: 12,
    totalSizeBytes: 20480,
    compressedSizeBytes: 10240,
    chunkCount: 1,
    isPasswordProtected: false,
    salt: "",
    iv: "",
    shareUrl: "https://example.com/s/AbCdEfGhIjKlMnOpQrStUvWx",
    ownerToken: "zl_edit_tokenValue1234567890",
    ownerTokenFingerprint: "abcdef012345",
    ...overrides,
  };
}

describe("parseShareIdInput", () => {
  it("parses raw share IDs, /s/ URLs, and query links", () => {
    assert.equal(
      parseShareIdInput("AbCdEfGhIjKlMnOpQrStUvWx"),
      "AbCdEfGhIjKlMnOpQrStUvWx",
    );
    assert.equal(
      parseShareIdInput("https://ziplink.example.com/s/AbCdEfGhIjKlMnOpQrStUvWx?foo=bar"),
      "AbCdEfGhIjKlMnOpQrStUvWx",
    );
    assert.equal(
      parseShareIdInput("/s/AbCdEfGhIjKlMnOpQrStUvWx"),
      "AbCdEfGhIjKlMnOpQrStUvWx",
    );
    assert.equal(
      parseShareIdInput("https://ziplink.example.com/?share=AbCdEfGhIjKlMnOpQrStUvWx"),
      "AbCdEfGhIjKlMnOpQrStUvWx",
    );
    assert.equal(parseShareIdInput("too-short"), null);
    assert.equal(parseShareIdInput("   "), null);
  });
});

describe("computeExtendedExpiry and inferExpiryOption", () => {
  it("infers expiry buckets cleanly", () => {
    const now = 1_750_000_000_000;
    assert.equal(inferExpiryOption(now + 1 * DAY_MS, now), "24h");
    assert.equal(inferExpiryOption(now + 7 * DAY_MS, now), "7d");
    assert.equal(inferExpiryOption(now + 25 * DAY_MS, now), "30d");
  });

  it("extends active links by addDays and caps at 30 days", () => {
    const now = 1_750_000_000_000;
    const sevenDaysLater = computeExtendedExpiry({
      nowMs: now,
      currentExpiresAtMs: now + 1 * DAY_MS,
      addDays: 7,
    });
    assert.equal(sevenDaysLater.nextExpiresAtMs, now + 8 * DAY_MS);
    assert.equal(sevenDaysLater.nextExpiryOption, "7d");
    assert.equal(sevenDaysLater.alreadyAtCap, false);

    const capped = computeExtendedExpiry({
      nowMs: now,
      currentExpiresAtMs: now + 26 * DAY_MS,
      addDays: 7,
    });
    assert.equal(capped.nextExpiresAtMs, now + 30 * DAY_MS);
    assert.equal(capped.nextExpiryOption, "30d");

    const alreadyMax = computeExtendedExpiry({
      nowMs: now,
      currentExpiresAtMs: now + 30 * DAY_MS,
      setDays: 30,
    });
    assert.equal(alreadyMax.alreadyAtCap, true);
  });

  it("revives expired share when extending from now", () => {
    const now = 1_750_000_000_000;
    const revived = computeExtendedExpiry({
      nowMs: now,
      currentExpiresAtMs: now - 3 * DAY_MS,
      addDays: 7,
    });
    assert.equal(revived.nextExpiresAtMs, now + 7 * DAY_MS);
    assert.equal(revived.nextExpiryOption, "7d");
  });
});

describe("Live share state & list persistence helpers", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).window = {
      location: { origin: "https://ziplink.test" },
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };
  });

  it("computes active, expiring-soon, expired, revoked, and missing states", () => {
    const now = 1_750_000_000_000;
    assert.equal(
      getLiveShareState({ createdAtMs: now, expiresAtMs: now + 2 * DAY_MS, syncStatus: "synced" }, now),
      "active",
    );
    assert.equal(
      getLiveShareState({ createdAtMs: now, expiresAtMs: now + 2 * 3600_000, syncStatus: "synced" }, now),
      "expiring-soon",
    );
    assert.equal(
      getLiveShareState({ createdAtMs: now, expiresAtMs: now - 1000, syncStatus: "synced" }, now),
      "expired",
    );
    assert.equal(
      getLiveShareState({ createdAtMs: now, expiresAtMs: now + DAY_MS, syncStatus: "revoked" }, now),
      "revoked",
    );
    assert.equal(
      getLiveShareState({ createdAtMs: now, expiresAtMs: now + DAY_MS, syncStatus: "missing" }, now),
      "missing",
    );
  });

  it("persists, upserts, merges remote metadata, updates tokens, and removes entries", () => {
    const rec = makeRecord();
    let list = upsertLiveShare([], rec, { ownerToken: rec.ownerToken });
    assert.equal(list.length, 1);
    assert.equal(list[0].ownerToken, rec.ownerToken);

    saveLiveShares(list);
    const reloaded = loadLiveShares();
    assert.equal(reloaded.length, 1);
    assert.equal(reloaded[0].shareId, rec.shareId);
    assert.ok(
      (globalThis.window as unknown as { localStorage: Storage }).localStorage.getItem(
        LIVE_SHARES_STORAGE_KEY,
      ),
    );

    const updatedRemote = makeRecord({
      ownerToken: undefined,
      ownerTokenFingerprint: undefined,
      expiresAtMs: rec.createdAtMs + 30 * DAY_MS,
      expiryOption: "30d",
    });
    const merged: LiveShareEntry = mergeRemoteShareMeta(list[0], updatedRemote);
    assert.equal(merged.expiresAtMs, updatedRemote.expiresAtMs);
    assert.equal(merged.ownerToken, rec.ownerToken);

    list = updateLiveShareOwnerToken(list, rec.shareId, "zl_edit_newToken12345678", "112233445566");
    assert.equal(list[0].ownerToken, "zl_edit_newToken12345678");
    assert.equal(list[0].ownerTokenFingerprint, "112233445566");

    list = removeLiveShareEntry(list, rec.shareId);
    assert.equal(list.length, 0);
  });
});
