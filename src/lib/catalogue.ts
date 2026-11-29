/**
 * Stock search list: a convenience list of large Bursa Malaysia companies (names and stock
 * codes, compiled 29 Nov 2026 from public listings). It is NOT a complete list and carries no
 * prices. Check the code against your broker statement. Any other stock can be typed in.
 */
export interface CatalogueEntry {
  code: string;
  name: string;
}

export const CATALOGUE_NOTE = 'Search covers about 35 large Bursa Malaysia companies. Not on the list? Type its name or code.';

export const CATALOGUE: readonly CatalogueEntry[] = [
  { code: '1155', name: 'Malayan Banking (Maybank)' },
  { code: '1295', name: 'Public Bank' },
  { code: '1023', name: 'CIMB Group' },
  { code: '5347', name: 'Tenaga Nasional' },
  { code: '5225', name: 'IHH Healthcare' },
  { code: '5183', name: 'Petronas Chemicals' },
  { code: '8869', name: 'Press Metal Aluminium' },
  { code: '5819', name: 'Hong Leong Bank' },
  { code: '1082', name: 'Hong Leong Financial Group' },
  { code: '6033', name: 'Petronas Gas' },
  { code: '5681', name: 'Petronas Dagangan' },
  { code: '6012', name: 'Maxis' },
  { code: '6947', name: 'CelcomDigi' },
  { code: '6888', name: 'Axiata Group' },
  { code: '4863', name: 'Telekom Malaysia' },
  { code: '3816', name: 'MISC' },
  { code: '4197', name: 'Sime Darby' },
  { code: '5285', name: 'SD Guthrie' },
  { code: '1961', name: 'IOI Corporation' },
  { code: '2445', name: 'Kuala Lumpur Kepong' },
  { code: '4707', name: 'Nestlé (Malaysia)' },
  { code: '4065', name: 'PPB Group' },
  { code: '1066', name: 'RHB Bank' },
  { code: '1015', name: 'AMMB Holdings' },
  { code: '3182', name: 'Genting' },
  { code: '4715', name: 'Genting Malaysia' },
  { code: '0166', name: 'Inari Amertron' },
  { code: '5296', name: 'MR D.I.Y. Group' },
  { code: '7084', name: 'QL Resources' },
  { code: '4677', name: 'YTL Corporation' },
  { code: '6742', name: 'YTL Power International' },
  { code: '5211', name: 'Sunway' },
  { code: '5398', name: 'Gamuda' },
  { code: '5326', name: '99 Speed Mart Retail' },
];

/** Case-insensitive match on name or code, best matches first. */
export function searchCatalogue(query: string, limit = 6): CatalogueEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return CATALOGUE.map((e) => {
    const n = e.name.toLowerCase();
    const score = e.code === q ? 0 : n.startsWith(q) ? 1 : n.split(/[\s()]+/).some((w) => w.startsWith(q)) ? 2 : n.includes(q) || e.code.includes(q) ? 3 : 9;
    return { e, score };
  })
    .filter((x) => x.score < 9)
    .sort((a, b) => a.score - b.score || a.e.name.localeCompare(b.e.name))
    .slice(0, limit)
    .map((x) => x.e);
}
