/** Names the player gives to citizens, towns and districts. */
export const maxNameLength = 32;
export const maxPlaces = 40;

export interface Place { id: number; name: string; x: number; z: number }

/** Trims a typed name, folds its spaces and limits its length. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, maxNameLength).trim();
}
