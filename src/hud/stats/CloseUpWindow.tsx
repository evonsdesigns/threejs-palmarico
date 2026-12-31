import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { game } from "../../logic/game";
import { edictDefinitions, type EdictId } from "../../logic/edicts";
import GameScene from "../../scene/GameScene";
import { edictImage } from "../action-hud/edict-images";

/** Drawn at a fixed size and fitted to the circle. */
const pixels = 256;
const edictSceneMs = 4500;

/** The round window: whoever or whatever was clicked last, up close; for a moment, the edict just issued. */
const CloseUpWindow: React.FC = () => {
  const scene = GameScene.instance;
  const subject = useSyncExternalStore(scene.onCloseUp, () => scene.closeUpSubject);
  const locked = useSyncExternalStore(scene.onCloseUp, () => scene.closeUpLocked);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [edict, setEdict] = useState<EdictId | null>(null);
  useEffect(() => {
    scene.setCloseUpCanvas(canvas.current);
    return () => scene.setCloseUpCanvas(null);
  }, [scene]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (id: EdictId) => {
      if (!edictImage(id)) return;
      clearTimeout(timer);
      setEdict(id);
      timer = setTimeout(() => setEdict(null), edictSceneMs);
    };
    game.edictListeners.add(show);
    return () => { game.edictListeners.delete(show); clearTimeout(timer); };
  }, []);

  return <>
    <div className="island-stats__crest" aria-label="Palmarico">
      <span className="island-stats__crest-sun" aria-hidden="true" />
      <span className="island-stats__crest-name">PALMARICO</span>
      <span className="island-stats__crest-subtitle">REPUBLICA</span>
      <canvas ref={canvas} width={pixels} height={pixels} hidden={!subject} className="island-stats__close-up" />
      {subject && <button type="button" className="island-stats__close-up-button" aria-label="Go to the close-up" title="Go there" onClick={() => scene.goToCloseUp()} />}
      {edict && <img className="island-stats__close-up" src={edictImage(edict)} referrerPolicy="no-referrer"
        alt={edictDefinitions.find((entry) => entry.id === edict)!.name} onError={() => setEdict(null)} />}
    </div>
    {subject && <button type="button" className="island-stats__lock" aria-pressed={locked} aria-label="Lock the close-up"
      title={locked ? "Follow clicks again" : "Keep watching"} onClick={() => scene.lockCloseUp(!locked)}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={locked ? "M5 7V5a3 3 0 0 1 6 0v2" : "M5 7V4a3 3 0 0 1 5.8-1"} fill="none" stroke="currentColor" strokeWidth="1.8" />
        <rect x="3" y="7" width="10" height="7" rx="1" fill="currentColor" />
      </svg>
    </button>}
  </>;
};

export default CloseUpWindow;
