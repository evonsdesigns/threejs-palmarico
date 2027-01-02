/** Keyboard shortcuts, listed in the help card (H or ?) and the README. */
export const shortcutList: { keys: string; action: string }[] = [
  { keys: "Space", action: "Pause or resume" },
  { keys: "1 – 5", action: "Game speed" },
  { keys: "B / E / V", action: "Build, Edicts or View panel" },
  { keys: "O", action: "Options menu" },
  { keys: "Arrows or W A S D", action: "Pan the view" },
  { keys: ", / .", action: "Rotate the view" },
  { keys: "+ / −", action: "Zoom in or out" },
  { keys: "[ / ] or right-click", action: "Rotate a building before placing" },
  { keys: "G / C", action: "Ground grid or construction grid" },
  { keys: "N", action: "Name the place in the middle of the view" },
  { keys: "~", action: "Cheats" },
  { keys: "Esc", action: "Cancel placement or close details" },
  { keys: "H or ?", action: "Show or hide this card" },
];

/** Whether a key press belongs to a text field or an open dialog rather than the game. */
export function typingTarget(target: EventTarget | null): boolean {
  if (typeof document !== "undefined" && document.querySelector("dialog[open]")) return true;
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || !!target.closest("dialog[open]");
}
