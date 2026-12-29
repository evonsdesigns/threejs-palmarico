/**
 * The treasury ledger. Every change to the treasury is recorded under a category, and
 * each month closes with its opening and closing balances, so the books reconcile:
 * opening + sum(entries) = closing. Anything not explained by a category lands in
 * "other", which should stay at zero.
 */
export const ledgerCategories = [
  "exports", "rent", "services", "media", "tourism", "interest", "grant", "aid", "buildings",
  "construction", "upkeep", "payroll", "imports", "edicts", "security", "recruitment", "raids", "storms", "swiss", "other",
] as const;
export type LedgerCategory = typeof ledgerCategories[number];
export type LedgerEntries = Partial<Record<LedgerCategory, number>>;

export const ledgerLabels: Record<LedgerCategory, string> = {
  exports: "Exports", rent: "Rent", services: "Service visits", media: "Broadcasts and papers", tourism: "Tourism", interest: "Bank income",
  grant: "Monthly grant", aid: "Aid and trade deals", buildings: "Markets, ranches and other buildings",
  construction: "Construction and upgrades", upkeep: "Building upkeep", payroll: "Wages", imports: "Imports",
  edicts: "Edicts and orders", security: "Policy costs per resident and guard", recruitment: "Overseas recruitment",
  raids: "Rebel raids", storms: "Storm repairs", swiss: "Transfers to your Swiss account", other: "Unexplained",
};

export interface LedgerMonth {
  month: number;
  opening: number;
  entries: LedgerEntries;
}

export interface ClosedLedgerMonth extends LedgerMonth {
  closing: number;
}

export const ledgerHistoryMonths = 12;

export function ledgerTotal(entries: LedgerEntries): number {
  return Object.values(entries).reduce((sum, amount) => sum + (amount ?? 0), 0);
}

export function addEntries(base: LedgerEntries, extra: LedgerEntries): LedgerEntries {
  const result: LedgerEntries = { ...base };
  for (const [category, amount] of Object.entries(extra) as [LedgerCategory, number][]) {
    if (!amount) continue;
    const value = (result[category] ?? 0) + amount;
    if (Math.abs(value) < 1e-9) delete result[category];
    else result[category] = value;
  }
  return result;
}

/** Breakdown of the monthly operating balance from `calculate()`; its parts sum to `balance`. */
export interface BalanceBreakdown {
  grant: number;
  tourism: number;
  interest: number;
  aid: number;
  security: number;
  payroll: number;
  upkeep: number;
  exports: number;
  services: number;
  buildings: number;
}
