import { parseWorldSave, type WorldSave } from "./world-save";
import { enumValue, numberValue, objectValue, optional, stringValue } from "./save-validation";

export const saveSlots = ["1", "2", "3", "autosave"] as const;
export type SaveSlot = typeof saveSlots[number];
export interface SaveHeader {
  slot: SaveSlot;
  savedAt: string;
  year: number;
  month: number;
  population: number;
  /** The address (its `?…` part) of the page the island was played on. */
  page?: string;
}

const listeners = new Set<() => void>();
export function onSavesChanged(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("palmarico-saves", 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore("islands");
      request.result.createObjectStore("headers", { keyPath: "slot" });
    };
    request.onerror = () => reject(request.error ?? new Error("Unable to open save storage."));
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Save storage is blocked by another tab. Close other Palmarico tabs and retry."));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

export function transactionFinished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("The save transaction was aborted."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Unable to access save storage."));
  });
}

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to read the save."));
  });
}

export async function writeSave(slot: SaveSlot, value: WorldSave, page?: string): Promise<void> {
  enumValue(saveSlots)(slot, "slot");
  const save = parseWorldSave(value);
  const database = await openDatabase();
  try {
    const transaction = database.transaction(["islands", "headers"], "readwrite");
    const finished = transactionFinished(transaction);
    const header: SaveHeader = {
      slot, savedAt: save.savedAt, year: save.game.state.year, month: save.game.state.month,
      population: save.game.state.population, ...(page === undefined ? {} : { page }),
    };
    transaction.objectStore("islands").put(save, slot);
    transaction.objectStore("headers").put(header);
    await finished;
    listeners.forEach((listener) => listener());
  } finally {
    database.close();
  }
}

export async function readSave(slot: SaveSlot): Promise<WorldSave | null> {
  enumValue(saveSlots)(slot, "slot");
  const database = await openDatabase();
  try {
    const transaction = database.transaction("islands", "readonly");
    const finished = transactionFinished(transaction);
    const [value] = await Promise.all([requestResult(transaction.objectStore("islands").get(slot)), finished]);
    return value === undefined ? null : parseWorldSave(value);
  } finally {
    database.close();
  }
}

/** Parks a save to load after the page reloads with a different island size. */
export async function writePendingLoad(value: WorldSave): Promise<void> {
  const save = parseWorldSave(value);
  const database = await openDatabase();
  try {
    const transaction = database.transaction("islands", "readwrite");
    const finished = transactionFinished(transaction);
    transaction.objectStore("islands").put(save, "pending");
    await finished;
  } finally {
    database.close();
  }
}

/** Takes (and clears) a save parked by `writePendingLoad`. */
export async function takePendingLoad(): Promise<WorldSave | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction("islands", "readwrite");
    const finished = transactionFinished(transaction);
    const store = transaction.objectStore("islands");
    const value = await requestResult(store.get("pending"));
    if (value !== undefined) store.delete("pending");
    await finished;
    return value === undefined ? null : parseWorldSave(value);
  } finally {
    database.close();
  }
}

export async function listSaveHeaders(): Promise<SaveHeader[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction("headers", "readonly");
    const finished = transactionFinished(transaction);
    const [value] = await Promise.all([requestResult(transaction.objectStore("headers").getAll()), finished]);
    if (!Array.isArray(value)) throw new Error("Invalid save-slot listing.");
    const parser = objectValue({
      slot: enumValue(saveSlots), savedAt: stringValue, year: numberValue(1950, 50000, true),
      month: numberValue(1, 12, true), population: numberValue(0, 100000, true), page: optional(stringValue),
    });
    return value.map((header) => parser(header, "save slot"));
  } finally {
    database.close();
  }
}
