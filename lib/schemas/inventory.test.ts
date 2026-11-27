import { describe, it, expect } from 'vitest';
import { inventoryItemSchema, optionalNumber } from './inventory';

describe('add item form values', () => {
  it('an untouched or blank number box is null, never NaN', () => {
    // react-hook-form runs the converter on the null default too, not only on typed text.
    for (const v of [null, undefined, '', '  ']) expect(optionalNumber(v)).toBeNull();
    expect(optionalNumber('3.5')).toBe(3.5);
    expect(optionalNumber(24)).toBe(24);
    expect(optionalNumber('0')).toBe(0);
  });

  const nameOnly = {
    name: 'House Vodka', category_id: null, rep_id: null, sku: '', unit: 'bottle',
    par_level: optionalNumber(null), cost_price: optionalNumber(null), sale_price: optionalNumber(null),
    current_stock: 0, bottle_size_ml: null, pour_size_oz: null, units_per_pack: null,
  };

  it('saves with only a name, using safe defaults', () => {
    expect(inventoryItemSchema.safeParse(nameOnly).success).toBe(true);
  });

  const message = (patch: object) => inventoryItemSchema.safeParse({ ...nameOnly, ...patch }).error?.issues[0]?.message;

  it('says plainly what is missing', () => {
    expect(message({ name: '   ' })).toBe('Name is required');
    expect(message({ current_stock: NaN })).toBe('Enter the starting stock, or 0 if there is none');
  });
});
