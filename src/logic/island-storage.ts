import { parseCustomIsland, type CustomIsland } from "./custom-island";
import { requestResult, transactionFinished } from "./save-storage";

/** Islands drawn in the editor, kept in this browser apart from the save slots. */
export interface IslandHeader {
  id: string;
  name: string;
  savedAt: string;
  size: number;
}

async function withStores<T>(mode: IDBTransactionMode, run: (islands: IDBObjectStore, headers: IDBObjectStore) => Promise<T> | void): Promise<T> {
  const request = indexedDB.open("palmarico-islands", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("islands", { keyPath: "id" });
    request.result.createObjectStore("headers", { keyPath: "id" });
  };
  const database = await requestResult(request);
  try {
    const transaction = database.transaction(["islands", "headers"], mode);
    const [result] = await Promise.all([run(transaction.objectStore("islands"), transaction.objectStore("headers")), transactionFinished(transaction)]);
    return result as T;
  } finally {
    database.close();
  }
}

export async function writeIsland(value: CustomIsland): Promise<void> {
  const island = parseCustomIsland(value);
  const header: IslandHeader = { id: island.id, name: island.name, savedAt: island.savedAt, size: island.terrain.size };
  await withStores<void>("readwrite", (islands, headers) => { islands.put(island); headers.put(header); });
}

export async function readIsland(id: string): Promise<CustomIsland | null> {
  const value = await withStores<unknown>("readonly", (islands) => requestResult(islands.get(id)));
  return value === undefined ? null : parseCustomIsland(value);
}

/** Newest first. */
export async function listIslands(): Promise<IslandHeader[]> {
  const headers = await withStores<IslandHeader[]>("readonly", (_, headers) => requestResult(headers.getAll()));
  return headers.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteIsland(id: string): Promise<void> {
  await withStores<void>("readwrite", (islands, headers) => { islands.delete(id); headers.delete(id); });
}
