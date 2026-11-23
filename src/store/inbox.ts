// The inbox: received cards saved on the device (localStorage), surviving reloads.
import { validateCard, type Card } from '../codec/card';

export interface InboxEntry {
  /** message id from the frames; also used to drop relayed copies */
  id: string;
  card: Card;
  receivedAt: number;
}

export const STORAGE_KEY = 'deadair.inbox.v1';
const MAX_ENTRIES = 200;

type KV = Pick<Storage, 'getItem' | 'setItem'>;

export class Inbox {
  private entries: InboxEntry[];
  private listeners = new Set<() => void>();

  constructor(private storage: KV | null = safeLocalStorage()) {
    this.entries = this.load();
  }

  all(): readonly InboxEntry[] {
    return this.entries;
  }

  has(id: string): boolean {
    return this.entries.some((e) => e.id === id);
  }

  /** Add a card. Returns false if this message id is already saved. */
  add(id: string, card: Card, receivedAt = Date.now()): boolean {
    if (this.has(id)) return false;
    this.entries = [{ id, card, receivedAt }, ...this.entries].slice(0, MAX_ENTRIES);
    this.save();
    return true;
  }

  remove(id: string): void {
    this.entries = this.entries.filter((e) => e.id !== id);
    this.save();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private load(): InboxEntry[] {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return [];
      const data: unknown = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      // Re-validate: storage could be stale or hand-edited.
      return data.flatMap((e) => {
        const card = validateCard(e?.card);
        return card && typeof e.id === 'string' && typeof e.receivedAt === 'number'
          ? [{ id: e.id, card, receivedAt: e.receivedAt }]
          : [];
      });
    } catch {
      return [];
    }
  }

  private save() {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // Storage full or blocked: keep working in memory.
    }
    this.listeners.forEach((fn) => fn());
  }
}

function safeLocalStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
