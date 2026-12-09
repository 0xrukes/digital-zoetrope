import { AppSettings, ZoetropeStrip } from '../types';

const SETTINGS_KEY = 'digital-zoetrope-settings-v1';
const DB_NAME = 'digital-zoetrope-db';
const DB_VERSION = 1;
const STRIPS_STORE = 'strips';

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: import.meta.env.VITE_GEMINI_API_KEY || '',
  modelId: 'gemini-nano-banana-3',
  imageSize: '2K',
  stylePreset: 'woodcut',
  strobeSync: false,
  cellInset: 0.025,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      apiKey: parsed.apiKey ?? DEFAULT_SETTINGS.apiKey,
      modelId: parsed.modelId || DEFAULT_SETTINGS.modelId,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors for settings
  }
}

function openStripsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STRIPS_STORE)) {
        db.createObjectStore(STRIPS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function loadCustomStrips(): Promise<ZoetropeStrip[]> {
  try {
    const db = await openStripsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STRIPS_STORE, 'readonly');
      const store = tx.objectStore(STRIPS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as ZoetropeStrip[]) ?? [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomStrip(strip: ZoetropeStrip): Promise<void> {
  try {
    const db = await openStripsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STRIPS_STORE, 'readwrite');
      tx.objectStore(STRIPS_STORE).put(strip);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal if IndexedDB is blocked
  }
}

export async function deleteCustomStrip(id: string): Promise<void> {
  try {
    const db = await openStripsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STRIPS_STORE, 'readwrite');
      tx.objectStore(STRIPS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal
  }
}
