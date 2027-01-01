import assert from 'node:assert/strict';
import test from 'node:test';
import { PropertyDraftStore } from '@pachi/database';
import type { AmenityDeclaration } from '@pachi/contracts';
import type { AuthenticatedRequest } from './auth.guard.js';
import { PropertyController } from './property.controller.js';

// No socket or DB. Exercise the real controller and store with deterministic query replies.
void test('provider create and versioned edits distinguish unknown, present, absent and clear', async () => {
  const id = '00000000-0000-4000-8000-000000000111';
  let current: AmenityDeclaration[] = [];
  let version = 0;
  function query(parts: TemplateStringsArray, ...params: unknown[]) {
    const sql = parts.join('?');
    if (sql.includes('phone_contacts')) return [{ account_id: 'provider', user_state: 'ACTIVE',
      phone_current: true, profile_state: 'ACTIVE', account_state: 'ACTIVE' }];
    if (sql.startsWith('INSERT INTO properties')) {
      current = JSON.parse(String(params.at(-1)));
      version++;
      return [{ id }];
    }
    if (sql.startsWith('INSERT INTO provider_property_relationships') || sql.startsWith('SELECT p.id FROM properties')) return [{ id }];
    if (sql.startsWith('SELECT publication_status')) return [{ publication_status: 'DRAFT' }];
    if (sql.startsWith('SELECT version,')) return [{ version, property_type: 'LAND' }];
    if (sql.startsWith('SELECT EXISTS')) return [{ blocked: false }];
    if (sql.startsWith('UPDATE properties')) {
      if (params[0]) current = JSON.parse(String(params[1]));
      version++;
      return [];
    }
    assert.match(sql, /p\.amenities/);
    return [{ id, version, property_type: 'LAND', amenities: current }];
  }
  const client = Object.assign(query, { begin: (run: (tx: typeof query) => unknown) => run(query) });
  const store = new PropertyDraftStore(client as unknown as ConstructorParameters<typeof PropertyDraftStore>[0]);
  const controller = new PropertyController(store, {} as never, {} as never, {} as never, {} as never);
  const request = { principal: { userId: 'provider' } } as AuthenticatedRequest;
  const present = { id: 'FENCED', state: 'PRESENT' } as const;
  const absent = { id: 'FENCED', state: 'ABSENT' } as const;
  const input = { property_type: 'LAND', region: 'Littoral', city: 'Douala', neighborhood: 'Synthetic', relationship_type: 'OWNER' } as const;
  await assert.rejects(controller.createProperty(request, { ...input, amenities: [present, absent] }), { status: 409 });
  assert.equal(version, 0);
  const draft = await controller.createProperty(request, { ...input, amenities: [present] });
  assert.deepEqual(draft.amenities, [present]);
  const edit = (expected_version: number, amenities: AmenityDeclaration[]) =>
    controller.updatePropertySpecifications(request, id, { expected_version, amenities });
  await assert.rejects(edit(1, [{ id: 'PARKING', state: 'PRESENT' }]), { status: 409 });
  assert.deepEqual((await edit(1, [absent])).amenities, [absent]);
  await assert.rejects(edit(1, []), { status: 409 });
  const resized = await controller.updatePropertySpecifications(request, id, { expected_version: 2, size_sqm: 725.5 });
  assert.deepEqual(resized.amenities, [absent]);
  assert.deepEqual((await edit(3, [])).amenities, []);
  assert.equal(version, 4);
});
