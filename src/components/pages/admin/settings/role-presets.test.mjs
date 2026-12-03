import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

function compile(url, requireModule = () => { throw Error('Unexpected runtime import'); }) {
  const code = ts.transpileModule(readFileSync(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const compiled = { exports: {} };
  new Function('module', 'exports', 'require', code)(compiled, compiled.exports, requireModule);
  return compiled.exports;
}
const { salesRolePresets, prepareSalesRolePreset } = compile(new URL('./role-presets.ts', import.meta.url));
const { catalog, validateGrant } = compile(new URL('../../../../../backend/src/modules/access/catalog.ts', import.meta.url), () => ({ AppError: { badRequest: message => Error(message) } }));

test('sales starting points grant only the exact intended actions and scopes', () => {
  assert.deepEqual(prepareSalesRolePreset('sales-rep', catalog).grants, [
    { resource: 'leads', action: 'read', scope: 'own' },
    { resource: 'leads', action: 'update', scope: 'own' },
    ...['read', 'create', 'update'].map(action => ({ resource: 'salesProposals', action, scope: 'own' })),
  ]);
  assert.deepEqual(prepareSalesRolePreset('sales-manager', catalog).grants, [
    { resource: 'leads', action: 'read', scope: 'all' },
    { resource: 'leads', action: 'create', scope: 'all' },
    { resource: 'leads', action: 'update', scope: 'all' },
    { resource: 'leads', action: 'assign', scope: 'all' },
    { resource: 'inquiries', action: 'read', scope: 'all' },
    { resource: 'inquiries', action: 'update', scope: 'all' },
    ...['read', 'create', 'update'].map(action => ({ resource: 'salesProposals', action, scope: 'all' })),
  ]);
});

test('every preset grant is supported by the real catalog and excludes privileged sales actions', () => {
  for (const preset of salesRolePresets) for (const grant of preset.grants) {
    assert.deepEqual(validateGrant(grant), grant);
    assert.ok(!['issue', 'accept', 'convert', 'consent', 'send', 'schedule', 'import', 'export', 'delete'].includes(grant.action));
    assert.ok(!['clients', 'commercial', 'campaigns'].includes(grant.resource));
  }
});

test('unsupported catalog actions or scopes disable the whole preset rather than broadening access', () => {
  assert.equal(prepareSalesRolePreset('unknown', catalog), null);
  assert.equal(prepareSalesRolePreset('sales-rep', {}), null);
  assert.equal(prepareSalesRolePreset('sales-rep', { ...catalog, salesProposals: { ...catalog.salesProposals, scopes: ['all'] } }), null);
  assert.equal(prepareSalesRolePreset('sales-manager', { ...catalog, salesProposals: { ...catalog.salesProposals, actions: ['read'] } }), null);
  assert.equal(prepareSalesRolePreset('sales-rep', { ...catalog, leads: { ...catalog.leads, scopes: ['all'] } }), null);
  assert.equal(prepareSalesRolePreset('sales-manager', { ...catalog, leads: { ...catalog.leads, actions: ['read', 'update'] } }), null);
});

test('customizing a draft does not mutate the reusable preset or the next draft', () => {
  const first = prepareSalesRolePreset('sales-rep', catalog);
  first.grants[0].scope = 'all';
  first.grants.push({ resource: 'leads', action: 'convert', scope: 'all' });
  const second = prepareSalesRolePreset('sales-rep', catalog);
  assert.equal(second.grants[0].scope, 'own');
  assert.equal(second.grants.length, 5);
});
