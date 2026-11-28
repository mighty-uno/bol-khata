import type {
  LedgerEntry,
  Product,
  QueuedLlmRequest,
  ReminderDraft,
  StoreProfile,
  UserProfile,
} from '../types/domain';

export interface BolKhataState {
  storeProfile: StoreProfile | null;
  customers: UserProfile[];
  products: Product[];
  entries: LedgerEntry[];
  reminders: ReminderDraft[];
  llmQueue: QueuedLlmRequest[];
}

const DB_NAME = 'bol_khata_db';
const DB_VERSION = 2;
const STATE_STORE = 'app_state';
const USER_PROFILES_STORE = 'user_profiles';
const STATE_KEY = 'singleton';

export function formatProfileIdentifier(profile: UserProfile): string {
  const parts = [
    profile.fatherOrSpouseName,
    profile.addressOrLandmark,
    profile.identifierTag,
    profile.phone ? `••••${profile.phone.slice(-4)}` : undefined,
  ].filter(Boolean);
  return parts.join(' • ');
}

export function createEmptyState(): BolKhataState {
  return {
    storeProfile: null,
    customers: [],
    products: [],
    entries: [],
    reminders: [],
    llmQueue: [],
  };
}

/**
 * Offline-first persistence layer backed by IndexedDB with a SEPARATE `user_profiles`
 * object store (table) alongside `app_state`, plus automatic in-memory fallback for Node/Vitest.
 */
export class BolKhataStorage {
  private memoryState: Omit<BolKhataState, 'customers'> | null = null;
  private memoryProfiles: Map<string, UserProfile> = new Map();
  private useMemoryOnly: boolean;

  constructor(options?: { memoryOnly?: boolean }) {
    this.useMemoryOnly = options?.memoryOnly ?? typeof indexedDB === 'undefined';
  }

  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STATE_STORE)) {
            db.createObjectStore(STATE_STORE);
          }
          if (!db.objectStoreNames.contains(USER_PROFILES_STORE)) {
            const profileStore = db.createObjectStore(USER_PROFILES_STORE, { keyPath: 'id' });
            profileStore.createIndex('by_name', 'name', { unique: false });
            profileStore.createIndex('by_phone', 'phone', { unique: false });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async getAllUserProfiles(): Promise<UserProfile[]> {
    if (this.useMemoryOnly) {
      return Array.from(this.memoryProfiles.values()).map((p) => structuredClone(p));
    }
    try {
      const db = await this.openDB();
      return await new Promise<UserProfile[]>((resolve, reject) => {
        const tx = db.transaction(USER_PROFILES_STORE, 'readonly');
        const store = tx.objectStore(USER_PROFILES_STORE);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as UserProfile[]) ?? []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      this.useMemoryOnly = true;
      return Array.from(this.memoryProfiles.values()).map((p) => structuredClone(p));
    }
  }

  async upsertUserProfile(profile: UserProfile): Promise<void> {
    this.memoryProfiles.set(profile.id, structuredClone(profile));
    if (this.useMemoryOnly) return;
    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(USER_PROFILES_STORE, 'readwrite');
        tx.objectStore(USER_PROFILES_STORE).put(profile);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.useMemoryOnly = true;
    }
  }

  async saveAllUserProfiles(profiles: UserProfile[]): Promise<void> {
    this.memoryProfiles.clear();
    for (const p of profiles) {
      this.memoryProfiles.set(p.id, structuredClone(p));
    }
    if (this.useMemoryOnly) return;
    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(USER_PROFILES_STORE, 'readwrite');
        const store = tx.objectStore(USER_PROFILES_STORE);
        store.clear();
        for (const p of profiles) {
          store.put(p);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this.useMemoryOnly = true;
    }
  }

  async load(): Promise<BolKhataState | null> {
    if (this.useMemoryOnly) {
      if (!this.memoryState && this.memoryProfiles.size === 0) return null;
      return {
        storeProfile: structuredClone(this.memoryState?.storeProfile ?? null),
        customers: Array.from(this.memoryProfiles.values()).map((p) => structuredClone(p)),
        products: structuredClone(this.memoryState?.products ?? []),
        entries: structuredClone(this.memoryState?.entries ?? []),
        reminders: structuredClone(this.memoryState?.reminders ?? []),
        llmQueue: structuredClone(this.memoryState?.llmQueue ?? []),
      };
    }

    try {
      const db = await this.openDB();
      const [rawState, profiles] = await Promise.all([
        new Promise<Partial<BolKhataState> | null>((resolve, reject) => {
          const tx = db.transaction(STATE_STORE, 'readonly');
          const req = tx.objectStore(STATE_STORE).get(STATE_KEY);
          req.onsuccess = () => resolve((req.result as Partial<BolKhataState>) ?? null);
          req.onerror = () => reject(req.error);
        }),
        this.getAllUserProfiles(),
      ]);

      if (!rawState && profiles.length === 0) return null;

      const resolvedProfiles =
        profiles.length > 0 ? profiles : (rawState?.customers ?? []);
      if (profiles.length === 0 && resolvedProfiles.length > 0) {
        await this.saveAllUserProfiles(resolvedProfiles);
      }

      return {
        storeProfile: rawState?.storeProfile ?? null,
        customers: resolvedProfiles,
        products: rawState?.products ?? [],
        entries: rawState?.entries ?? [],
        reminders: rawState?.reminders ?? [],
        llmQueue: rawState?.llmQueue ?? [],
      };
    } catch {
      this.useMemoryOnly = true;
      return null;
    }
  }

  async save(state: BolKhataState): Promise<void> {
    const { customers, ...rest } = state;
    this.memoryState = structuredClone(rest);
    await this.saveAllUserProfiles(customers);
    if (this.useMemoryOnly) return;

    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STATE_STORE, 'readwrite');
        const req = tx.objectStore(STATE_STORE).put(rest, STATE_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      this.useMemoryOnly = true;
    }
  }

  async clear(): Promise<void> {
    this.memoryState = null;
    this.memoryProfiles.clear();
    if (this.useMemoryOnly) return;
    try {
      const db = await this.openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STATE_STORE, USER_PROFILES_STORE], 'readwrite');
        tx.objectStore(STATE_STORE).delete(STATE_KEY);
        tx.objectStore(USER_PROFILES_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore cleanup errors
    }
  }
}
