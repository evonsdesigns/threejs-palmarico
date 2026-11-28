export type BuildingOccupantRole = "staff" | "guest" | "resident" | "student";

export interface BuildingOccupant {
  citizenId: number;
  role: BuildingOccupantRole;
}

export class BuildingOccupants {
  private snapshot: { buildingIndex: number | null; people: readonly BuildingOccupant[] } = { buildingIndex: null, people: [] };
  private readonly listeners = new Set<() => void>();

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  update(buildingIndex: number | null, people: BuildingOccupant[]) {
    const previous = this.snapshot;
    if (previous.buildingIndex === buildingIndex && previous.people.length === people.length
      && previous.people.every((person, i) => person.citizenId === people[i].citizenId && person.role === people[i].role)) return;
    this.snapshot = { buildingIndex, people };
    this.listeners.forEach((listener) => listener());
  }
}

export const buildingOccupants = new BuildingOccupants();
