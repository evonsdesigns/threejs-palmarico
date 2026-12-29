import React, { useState, useSyncExternalStore } from "react";
import { Paper, Typography } from "@mui/material";
import { game } from "../../logic/game";
import GameScene from "../../scene/GameScene";

const link: React.CSSProperties = { marginTop: 6, padding: 0, border: 0, background: "none", color: "#6b4d2c", font: "bold 10px Georgia, serif", cursor: "pointer", textDecoration: "underline" };

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateOf = (month: number) => `${monthNames[month % 12]} ${Math.floor(month / 12)}`;

/** The latest notice, with a history of recent ones newest first. */
const NotificationsPanel: React.FC = () => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const [open, setOpen] = useState(false);
  const history = [...state.noticeLog].reverse();
  return (
    <Paper role="status" elevation={6} sx={{ border: '2px solid #70553b', boxShadow: '0 6px 10px rgba(0,0,0,0.4)', position: 'absolute', bottom: 'calc(var(--hud-stats-width) + 140px)', right: 0, width: 'var(--hud-stats-width)', boxSizing: 'border-box', borderRadius: 1, p: 1.5, bgcolor: '#e5d19c', pointerEvents: 'auto' }}>
      {open && <ol aria-label="Notice history" style={{ listStyle: "none", margin: "0 0 8px", padding: "0 0 6px", maxHeight: 220, overflowY: "auto", borderBottom: "1px solid #a88d5f" }}>
        {history.length === 0 && <li style={{ fontSize: 11 }}>No notices yet.</li>}
        {history.map((entry, index) => <li key={`${entry.month}-${index}`} style={{ fontSize: 11, lineHeight: 1.3, padding: "3px 0", borderTop: index ? "1px dotted #b39b6c" : undefined }}>
          <b style={{ color: "#6b4d2c" }}>{dateOf(entry.month)}</b> {entry.text}
        </li>)}
      </ol>}
      <Typography variant="caption" color="text.primary" component="div">{state.notice}</Typography>
      <button type="button" aria-expanded={open} aria-label={open ? "Hide notice history" : `Show notice history (${history.length})`}
        onClick={() => setOpen(!open)}
        style={link}>
        {open ? "Hide history" : `History (${history.length})`}
      </button>
      {state.battle && <button type="button" style={{ ...link, marginLeft: 12 }} onClick={() => GameScene.instance.moveCameraTo(state.battle!.x, state.battle!.z)}>See the fighting</button>}
    </Paper>
  );
};

export default NotificationsPanel;
