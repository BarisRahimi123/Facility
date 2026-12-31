// Kept out of the client component file so server components can pass a kind as a prop.

export const DataGapKinds = {
  FACILITY: 'facility',
  BUILDING: 'building',
} as const;
export type DataGapKind = typeof DataGapKinds[keyof typeof DataGapKinds];
