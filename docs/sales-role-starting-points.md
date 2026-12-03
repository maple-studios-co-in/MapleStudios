# Sales role starting points

Owners can choose **Use Sales Rep** or **Use Sales Manager** while creating a role in Settings → Roles & permissions. Selecting a starting point replaces the unsaved name, description and grant list. Review or customize the permissions, then use the existing **Create role** action. Role assignment is a separate owner action; these presets never create or assign roles automatically.

| Starting point | Grants |
| --- | --- |
| Sales Rep | `leads.read` and `leads.update`, restricted to the stored assigned employee account (`own`). |
| Sales Manager | `leads.read`, `create`, `update`, `assign` for all leads; `inquiries.read` and `update` for all enquiries. |

Neither preset grants client conversion, client or commercial records, consent changes, campaign actions, imports, exports or deletion. Existing personal workspace access is unchanged. Presets are unavailable when the server permission catalog cannot support every required grant; no scope is silently broadened.

After creating a role, assign it explicitly through People & access. These resources use an organization-wide role binding; the Rep's `own` grants still restrict visible and editable leads to its assigned account. Custom roles and existing role editing remain available.
