// Your photos. They stay in this browser, and go to your partner's when you are both here.

export interface Photo {
  id: string;
  /** When it was taken, in milliseconds. */
  at: number;
  /** The picture itself, as a data URL. */
  data: string;
}

const NAME = "justus_island_album";
const SHELF = "photos";
const MOST = 120;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(SHELF, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function use<T>(mode: IDBTransactionMode, work: (shelf: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const album = await open();
  try {
    return await new Promise((resolve, reject) => {
      const change = album.transaction(SHELF, mode);
      const request = work(change.objectStore(SHELF));
      change.oncomplete = () => resolve(request.result);
      change.onerror = change.onabort = () => reject(change.error);
    });
  } finally {
    album.close();
  }
}

/** Newest first. Empty where the browser keeps nothing, such as in some private windows. */
export async function listPhotos(): Promise<Photo[]> {
  try {
    return ((await use("readonly", (shelf) => shelf.getAll())) as Photo[]).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export async function keepPhoto(photo: Photo): Promise<boolean> {
  try {
    await use("readwrite", (shelf) => shelf.put(photo));
    for (const old of (await listPhotos()).slice(MOST)) await throwAway(old.id);
    return true;
  } catch {
    return false;
  }
}

export async function throwAway(id: string): Promise<void> {
  try {
    await use("readwrite", (shelf) => shelf.delete(id));
  } catch {}
}
