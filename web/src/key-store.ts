// Non-extractable identity keys live in IndexedDB on this device. IndexedDB
// keeps the CryptoKey handles; JavaScript cannot export the private keys back
// out. Clearing site data, or losing the device, drops the handles. See vault.ts
// for why this is not wrapped to the passkey.

import { publicIdFromSpki, type IdentityKeys } from "./vault";

const DB_NAME = "quoin-vault";
const STORE = "identity";
const SELF = "self";
const ACTIVE = "active";

type StoredIdentity = {
  id: string;
  publicId: string;
  encPrivate?: CryptoKey;
  encPublic?: CryptoKey;
  signPrivate?: CryptoKey;
  signPublic?: CryptoKey;
  encSpki?: ArrayBuffer;
  signSpki?: ArrayBuffer;
};

/**
 * Load the identity marked active. When that record has no encryption key, fall
 * back to the legacy self record.
 */
export async function loadIdentity(): Promise<IdentityKeys | null> {
  const database = await openDb();
  try {
    const store = database.transaction(STORE, "readonly").objectStore(STORE);
    const active = await requestToPromise<StoredIdentity | undefined>(store.get(ACTIVE));
    const named = active?.publicId
      ? await requestToPromise<StoredIdentity | undefined>(store.get(active.publicId))
      : undefined;
    const stored = named?.encPrivate
      ? named
      : await requestToPromise<StoredIdentity | undefined>(store.get(SELF));
    return await keysFrom(stored);
  } finally {
    database.close();
  }
}

/**
 * Load the identity stored under this public id. A record with no encryption key
 * is treated as missing.
 */
export async function loadIdentityFor(publicId: string): Promise<IdentityKeys | null> {
  const database = await openDb();
  try {
    const stored = await requestToPromise<StoredIdentity | undefined>(
      database.transaction(STORE, "readonly").objectStore(STORE).get(publicId),
    );
    return await keysFrom(stored?.encPrivate ? stored : undefined);
  } finally {
    database.close();
  }
}

/**
 * Store an identity under its public id, mirror it as the self record, and mark
 * it active. If self still names a different identity, that older record is
 * copied under its own public id first so it is not lost.
 */
export async function saveIdentity(keys: IdentityKeys): Promise<void> {
  const database = await openDb();
  try {
    const store = database.transaction(STORE, "readwrite").objectStore(STORE);
    const legacy = await requestToPromise<StoredIdentity | undefined>(store.get(SELF));
    if (legacy?.encPrivate && legacy.publicId && legacy.publicId !== keys.publicId) {
      const kept = await requestToPromise<StoredIdentity | undefined>(store.get(legacy.publicId));
      if (!kept?.encPrivate) {
        await requestToPromise(store.put({ ...legacy, id: legacy.publicId }));
      }
    }

    const record: StoredIdentity = {
      id: keys.publicId,
      publicId: keys.publicId,
      encPrivate: keys.encPrivateKey,
      encPublic: keys.encPublicKey,
      signPrivate: keys.signPrivateKey,
      signPublic: keys.signPublicKey,
      encSpki: copyBuffer(keys.encSpki),
      signSpki: copyBuffer(keys.signSpki),
    };
    await requestToPromise(store.put(record));
    await requestToPromise(store.put({ ...record, id: SELF }));
    await requestToPromise(store.put({ id: ACTIVE, publicId: keys.publicId }));
  } finally {
    database.close();
  }
}

/**
 * Rebuild identity keys from a stored record. The record is ignored when a key
 * is missing, or when the stored public id does not match the hash of the
 * encryption key.
 */
async function keysFrom(stored: StoredIdentity | undefined): Promise<IdentityKeys | null> {
  if (!stored?.encPrivate || !stored.encPublic || !stored.signPrivate || !stored.signPublic || !stored.encSpki || !stored.signSpki) {
    return null;
  }

  const encSpki = new Uint8Array(stored.encSpki);
  const signSpki = new Uint8Array(stored.signSpki);
  const publicId = await publicIdFromSpki(encSpki);
  if (publicId !== stored.publicId) {
    return null;
  }

  return {
    publicId,
    encPublicKey: stored.encPublic,
    encPrivateKey: stored.encPrivate,
    signPublicKey: stored.signPublic,
    signPrivateKey: stored.signPrivate,
    encSpki,
    signSpki,
  };
}

/**
 * Delete the database that holds the identity keys. If another tab still has it
 * open, this still resolves, and the browser finishes the delete when that tab
 * closes.
 */
export function clearIdentity(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("The key store did not close."));
    request.onblocked = () => resolve();
  });
}

/**
 * Open the quoin-vault database, creating the identity store the first time it
 * is used.
 */
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The key store did not open."));
  });
}

/**
 * Wait for one IndexedDB request and return its result, or reject with the
 * request's error.
 */
function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The key store did not answer."));
  });
}

/**
 * Copy bytes into a fresh ArrayBuffer so IndexedDB keeps its own copy if the
 * caller reuses the original buffer.
 */
function copyBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}
