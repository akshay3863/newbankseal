/**
 * A bank's branches as visitors browse them: bank, then state, then city, then branch.
 * Only the branches are stored; the levels above are grouped from each branch's city, so
 * the tree can never disagree with the cities table.
 */

/** One branch on a bank's public page. The branch phone stays admin-only: it is sometimes the desk's line. */
export interface BranchSummary {
  slug: string;
  name: string;
  ifsc: string | null;
  addressLine: string | null;
  pincode: string | null;
  cityName: string;
  citySlug: string;
  state: string;
  /** Open auctions at this branch, by the browse page's default scope. */
  listingCount: number;
}

/** A bank's public profile: what `/banks/[slug]` shows above its auctions. */
export interface BankProfile {
  slug: string;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  about: string | null;
  website: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  branches: BranchSummary[];
}

export interface BranchTreeCity<T> {
  name: string;
  branches: T[];
}

export interface BranchTreeState<T> {
  state: string;
  cities: Array<BranchTreeCity<T>>;
}

/** Groups branches by state, then city, keeping both in alphabetical order. */
export function groupBranches<T extends { state: string; cityName: string; name: string }>(rows: readonly T[]): Array<BranchTreeState<T>> {
  const states = new Map<string, Map<string, T[]>>();
  for (const row of rows) {
    const cities = states.get(row.state) ?? new Map<string, T[]>();
    states.set(row.state, cities);
    cities.set(row.cityName, [...(cities.get(row.cityName) ?? []), row]);
  }
  const byName = (a: string, b: string) => a.localeCompare(b, 'en');
  return [...states.entries()]
    .sort(([a], [b]) => byName(a, b))
    .map(([state, cities]) => ({
      state,
      cities: [...cities.entries()]
        .sort(([a], [b]) => byName(a, b))
        .map(([name, branches]) => ({ name, branches: [...branches].sort((a, b) => byName(a.name, b.name)) })),
    }));
}

/** One line of address, skipping the parts that are not known. */
export function formatAddress(parts: { addressLine?: string | null; city?: string | null; state?: string | null; pincode?: string | null }): string {
  const place = [parts.city, parts.state].filter(Boolean).join(', ');
  return [parts.addressLine, [place, parts.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}
