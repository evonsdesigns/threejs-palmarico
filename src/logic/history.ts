import { factionIds, type FactionId, type FactionStateMap } from "./island";

/**
 * Political memory: monthly support and faction respect, and the decisions behind
 * them, so the Almanac can show trends and explain why support moved.
 */
export interface PoliticalMonth {
  month: number;
  support: number;
  factions: Record<FactionId, number>;
}

export interface PolicyEntry {
  month: number;
  text: string;
}

export const politicalHistoryMonths = 24;
export const islandHistoryMonths = 60;

/** One month's island statistics for the Almanac's history charts. */
export interface IslandMonth {
  month: number;
  population: number;
  approval: number;
  treasury: number;
  net: number;
  harvested: number;
  tourists: number;
  educated: number;
  support: number;
}

export const historyMetrics = ["population", "approval", "treasury", "net", "harvested", "tourists", "educated", "support"] as const;
export type HistoryMetric = typeof historyMetrics[number];
export const historyMetricDetails: Record<HistoryMetric, { label: string; format: (value: number) => string }> = {
  population: { label: "Population", format: (value) => `${Math.round(value)} citizens` },
  approval: { label: "Happiness", format: (value) => `${Math.round(value)}% approval` },
  treasury: { label: "Treasury", format: (value) => `$${Math.round(value).toLocaleString()}` },
  net: { label: "Monthly net", format: (value) => `${value < 0 ? "−" : ""}$${Math.abs(Math.round(value)).toLocaleString()}` },
  harvested: { label: "Production", format: (value) => `${value.toFixed(1)} loads harvested` },
  tourists: { label: "Tourists", format: (value) => `${Math.round(value)} on the island` },
  educated: { label: "Education", format: (value) => `${Math.round(value)}% schooled` },
  support: { label: "Support", format: (value) => `${Math.round(value)}% would vote for you` },
};

export function recordIslandMonth(history: readonly IslandMonth[], entry: IslandMonth): IslandMonth[] {
  return [...history, entry].slice(-islandHistoryMonths);
}
export const policyLogEntries = 30;

export function recordPoliticalMonth(history: readonly PoliticalMonth[], month: number, support: number, factions: FactionStateMap): PoliticalMonth[] {
  const entry: PoliticalMonth = {
    month, support: Math.round(support),
    factions: Object.fromEntries(factionIds.map((id) => [id, Math.round(factions[id].respect)])) as Record<FactionId, number>,
  };
  return [...history, entry].slice(-politicalHistoryMonths);
}

export function recordPolicy(log: readonly PolicyEntry[], month: number, text: string): PolicyEntry[] {
  return [...log, { month, text }].slice(-policyLogEntries);
}

export interface SupportShift {
  change: number;
  /** Factions whose respect moved most, largest first. */
  movers: { faction: FactionId; change: number }[];
  /** Policy decisions taken during the compared period. */
  decisions: PolicyEntry[];
}

/** Why support moved over the last `months` recorded months. */
export function supportShift(history: readonly PoliticalMonth[], log: readonly PolicyEntry[], months = 3): SupportShift | null {
  if (history.length < 2) return null;
  const last = history[history.length - 1];
  const first = history[Math.max(0, history.length - 1 - months)];
  const movers = factionIds.map((faction) => ({ faction, change: last.factions[faction] - first.factions[faction] }))
    .filter((entry) => entry.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 3);
  return { change: last.support - first.support, movers, decisions: log.filter((entry) => entry.month >= first.month && entry.month <= last.month) };
}
