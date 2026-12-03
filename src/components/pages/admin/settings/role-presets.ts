import type { Catalog, Grant } from './RoleEditor';

type RolePreset = {
  id: string;
  name: string;
  description: string;
  grants: Grant[];
};

/** Starting forms only: saving a role and assigning it remain separate owner actions. */
export const salesRolePresets: RolePreset[] = [
  {
    id: 'sales-rep',
    name: 'Sales Rep',
    description: 'Read and update assigned leads; read, create and edit their proposal drafts.',
    grants: [
      { resource: 'leads', action: 'read', scope: 'own' },
      { resource: 'leads', action: 'update', scope: 'own' },
      { resource: 'salesProposals', action: 'read', scope: 'own' },
      { resource: 'salesProposals', action: 'create', scope: 'own' },
      { resource: 'salesProposals', action: 'update', scope: 'own' },
    ],
  },
  {
    id: 'sales-manager',
    name: 'Sales Manager',
    description: 'Read, create, update and assign all leads; read and update all enquiries; prepare proposal drafts for all leads.',
    grants: [
      { resource: 'leads', action: 'read', scope: 'all' },
      { resource: 'leads', action: 'create', scope: 'all' },
      { resource: 'leads', action: 'update', scope: 'all' },
      { resource: 'leads', action: 'assign', scope: 'all' },
      { resource: 'inquiries', action: 'read', scope: 'all' },
      { resource: 'inquiries', action: 'update', scope: 'all' },
      { resource: 'salesProposals', action: 'read', scope: 'all' },
      { resource: 'salesProposals', action: 'create', scope: 'all' },
      { resource: 'salesProposals', action: 'update', scope: 'all' },
    ],
  },
];

/** Fail closed on catalog drift; never silently create a partially supported role. */
export function prepareSalesRolePreset(id: string, catalog: Catalog): Omit<RolePreset, 'id'> | null {
  const preset = salesRolePresets.find(entry => entry.id === id);
  if (!preset || preset.grants.some(grant => {
    const resource = catalog[grant.resource];
    return !resource?.actions.includes(grant.action) || !resource.scopes.includes(grant.scope)
      || (grant.resource === 'leads' && grant.scope === 'own' && !['read', 'update'].includes(grant.action));
  })) return null;
  return { name: preset.name, description: preset.description, grants: preset.grants.map(grant => ({ ...grant })) };
}
