export function sheetNumberSort(sheetNumber: string) {
  return sheetNumber.replace(/\d+/g, (digits) => digits.padStart(4, '0'));
}

export function disciplineOf(sheetNumber: string) {
  const upper = sheetNumber.toUpperCase();
  if (upper.startsWith('FP')) return 'FP';
  const letter = upper.match(/^[A-Z]/)?.[0] || 'O';
  return ['G', 'C', 'L', 'A', 'S', 'M', 'E', 'P', 'T', 'K'].includes(letter) ? letter : 'O';
}
