import { z } from 'zod';
import { IdentityError } from './identity.js';

const plot = ['WATER_CONNECTION', 'ELECTRICITY_CONNECTION', 'FENCED'] as const;
const ids = [...plot, 'PARKING', 'BACKUP_POWER', 'AIR_CONDITIONING'] as const;
const declarations = z.array(z.strictObject({
  id: z.enum(ids),
  state: z.enum(['PRESENT', 'ABSENT']),
})).max(ids.length);
export type Amenities = z.infer<typeof declarations>;

export function amenities(value: unknown, type: string): Amenities {
  if (value === undefined) return [];
  if (Array.isArray(value) && value.length <= ids.length) {
    const result = declarations.safeParse(value);
    if (result.success && new Set(result.data.map(entry => entry.id)).size === result.data.length &&
        (type !== 'LAND' || result.data.every(entry => plot.some(id => id === entry.id)))) {
      return result.data.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    }
  }
  throw new IdentityError('PROPERTY_INPUT_INVALID', 'Check the amenity choices for this property type');
}
