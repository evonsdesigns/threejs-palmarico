/** Translate transient array indices through a world edit using durable identities. */
export function buildingIndexRemap(previous: readonly { id: number }[], next: readonly { id: number }[]) {
  const indices = new Map(next.map((building, index) => [building.id, index]));
  return (index: number | null): number | null => {
    if (index === null) return null;
    const building = previous[index];
    if (!building) throw new Error("Cannot remap a missing building reference.");
    return indices.get(building.id) ?? null;
  };
}
