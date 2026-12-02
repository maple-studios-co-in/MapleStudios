import { expect, it } from 'vitest';
import { canVisitAdmin } from '../../../src/lib/admin/permissions';
it('admits only individual owners to the WhatsApp navigation and direct pages', () => {
  expect(canVisitAdmin({ role: 'owner' }, '/admin/whatsapp')).toBe(true);
  expect(canVisitAdmin({ role: 'owner' }, '/admin/whatsapp/conversations')).toBe(true);
  for (const role of ['admin', 'member']) {
    expect(canVisitAdmin({ role, permissions: { whatsapp: ['read'], socialAccounts: ['read'] } }, '/admin/whatsapp')).toBe(false);
  }
  expect(canVisitAdmin(null, '/admin/whatsapp')).toBe(false);
});
