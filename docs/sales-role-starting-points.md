# Sales role starting points

Owners can choose **Use Sales Rep** or **Use Sales Manager** while creating a role in Settings → Roles & permissions. Selecting a starting point replaces the unsaved name, description and grant list. Review or customize the permissions, then use the existing **Create role** action. Role assignment is a separate owner action; these presets never create or assign roles automatically.

| Starting point | Grants |
| --- | --- |
| Sales Rep | `leads.read` and `leads.update`, restricted to the stored assigned account (`own`); `salesProposals.read`, `create` and `update` for those assigned leads (`own`). |
| Sales Manager | `leads.read`, `create`, `update`, `assign` for all leads; `inquiries.read` and `update` for all enquiries; `salesProposals.read`, `create` and `update` for all leads. |

Neither preset grants proposal issue, acceptance or export, client conversion, client or commercial records, consent changes, campaign actions, imports, exports or deletion. Existing personal workspace access is unchanged. Presets are unavailable when the server permission catalog cannot support every required grant; no scope is silently broadened.

After creating a role, assign it explicitly through People & access. These resources use an organization-wide role binding; the Rep's `own` grants still restrict visible and editable leads to its assigned account. Custom roles and existing role editing remain available.

Manager is explicitly an all-leads starting form. A team-scoped alternative is not implemented; choosing a starting form does not approve or apply its grants.

New lead assignments require an active, setup-complete account with effective `leads.read` and `leads.update` for its own assigned-lead context. The picker filters accounts that do not meet that check; writes recheck readiness. Existing assignments remain until explicitly changed, even when access is later removed. No roles are inferred from names or assigned automatically.

The import wizard requires an explicit purpose. The API accepts optional `purpose` (trimmed, 1–1000 characters when supplied) so older import clients continue working. Newly created leads and leads whose empty fields are filled retain the purpose in the import activity, linked by its batch reference; subsequent imports append rather than replace that history. Skipped duplicates and unchanged rows retain their existing data and receive no new import activity. Legacy imports without purpose remain unspecified. Purpose never changes consent, engagement, stage or buying-intent evidence.
