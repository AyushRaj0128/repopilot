export type SizeLabel = 'size/XS' | 'size/S' | 'size/M' | 'size/L' | 'size/XL';

export const ALL_SIZE_LABELS: SizeLabel[] = [
  'size/XS',
  'size/S',
  'size/M',
  'size/L',
  'size/XL'
];

export function calculateSizeLabel(totalChangedLines: number): SizeLabel {
  if (totalChangedLines < 10) {
    return 'size/XS';
  }
  if (totalChangedLines < 50) {
    return 'size/S';
  }
  if (totalChangedLines < 250) {
    return 'size/M';
  }
  if (totalChangedLines < 1000) {
    return 'size/L';
  }
  return 'size/XL';
}
