import { useRef, useSyncExternalStore } from "react";
import { game, type GameSnapshot } from "../logic/game";

/** Equal when both are lists of the same values, or the same value. */
export function sameValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

/**
 * Part of the game's state. The component redraws only when that part changes, not on every
 * update of the game. Return a plain value or a flat list of them.
 */
export function useGame<T>(select: (state: GameSnapshot) => T): T {
  const last = useRef<{ value: T } | null>(null);
  return useSyncExternalStore(game.subscribe, () => {
    const value = select(game.getSnapshot());
    if (!last.current || !sameValues(last.current.value, value)) last.current = { value };
    return last.current.value;
  });
}
