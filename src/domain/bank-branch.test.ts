import { describe, expect, it } from 'vitest';
import { formatAddress, groupBranches } from './bank-branch';

describe('groupBranches', () => {
  it('nests branches under state and city, each level in order', () => {
    const tree = groupBranches([
      { name: 'Vesu', cityName: 'Surat', state: 'Gujarat' },
      { name: 'Andheri', cityName: 'Mumbai', state: 'Maharashtra' },
      { name: 'Vachhra', cityName: 'Surat', state: 'Gujarat' },
      { name: 'Navrangpura', cityName: 'Ahmedabad', state: 'Gujarat' },
    ]);
    expect(tree.map((node) => node.state)).toEqual(['Gujarat', 'Maharashtra']);
    expect(tree[0]!.cities.map((city) => city.name)).toEqual(['Ahmedabad', 'Surat']);
    expect(tree[0]!.cities[1]!.branches.map((branch) => branch.name)).toEqual(['Vachhra', 'Vesu']);
  });

  it('is empty for a bank with no branches', () => {
    expect(groupBranches([])).toEqual([]);
  });
});

describe('formatAddress', () => {
  it('leaves out what is not known', () => {
    expect(formatAddress({ addressLine: 'Ring Road', city: 'Surat', state: 'Gujarat', pincode: '395002' })).toBe('Ring Road, Surat, Gujarat 395002');
    expect(formatAddress({ city: 'Surat', pincode: null })).toBe('Surat');
    expect(formatAddress({})).toBe('');
  });
});
