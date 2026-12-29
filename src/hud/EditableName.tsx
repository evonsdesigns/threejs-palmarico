import React, { useState } from "react";
import { maxNameLength } from "../logic/names";

/** A name that turns into a text field when clicked. Enter or clicking away keeps it, Esc does not. */
const EditableName: React.FC<{ name: string; label: string; editing?: boolean; onRename: (name: string) => void; onCancel?: () => void }> = ({ name, label, editing: initially = false, onRename, onCancel }) => {
  const [editing, setEditing] = useState(initially);
  if (!editing) return <button type="button" className="editable-name" title="Rename" onClick={() => setEditing(true)}>{name}</button>;
  let settled = false;
  const finish = (value: string | null) => {
    if (settled) return;
    settled = true;
    setEditing(false);
    if (value === null || value === name) onCancel?.();
    else onRename(value);
  };
  return <input className="editable-name__field" aria-label={label} defaultValue={name} maxLength={maxNameLength} autoFocus
    onFocus={(event) => event.target.select()}
    onBlur={(event) => finish(event.target.value)}
    onKeyDown={(event) => {
      event.stopPropagation();
      if (event.key === "Enter") finish(event.currentTarget.value);
      if (event.key === "Escape") finish(null);
    }} />;
};

export default EditableName;
