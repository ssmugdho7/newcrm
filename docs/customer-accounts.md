# Customer accounts and contacts

Open **Customers** in the staff workspace as an administrator. Search by name or main phone. Open an account to edit its details or manage individual contacts. Each contact has its own sign-in email and password. The CRM does not send invitations or passwords. Set the password using the approved onboarding process before enabling customer access.

Each contact also has its own portal rights, as in the legacy CRM: **Projects** (projects, tasks and milestones), **Invoices** (invoices and their payments), **Estimates** and **Support** (their own tickets). A site worker can follow a project without seeing what the account owes, and a bookkeeper can see invoices without opening tickets. The API enforces the rights on every portal list and detail route (`App\Support\PortalPermissions`); the portal menu only hides what the API would refuse. New contacts start with every right, like the legacy add-contact form. Contracts and proposals rights are kept from legacy data for when those portal pages exist. Shared files and visits are still visible to every contact on the account.

Switch **Allow customer portal access** off to block sign-in and revoke outstanding CRM sessions. Changing an email or setting a new password also revokes the contact's active sessions. These controls apply to the contact rather than the entire account. The portal derives account scope from the authenticated contact.

Open **Leads → Convert** to review the lead's prefilled account details. You can add a contact during conversion or add contacts later. Conversion creates exactly one customer per lead, links the records and marks the lead as won in the same transaction. Duplicate contact emails return a validation error and leave the lead unchanged. Opening the conversion link again opens the existing customer.

The migration adds service and billing addresses, account phone, a unique source-lead link, contact phone and title, and a per-contact portal access timestamp. Existing demo contacts remain eligible to sign in. Contacts that existed before per-contact rights keep every right. Customer deletion, invitation and password-reset delivery, per-contact file sharing, and legacy custom-field migration remain separate parity work.

## Account managers and groups

These replace the legacy "customer admins" (`tblcustomer_admins`) and customer groups (`tblcustomers_groups`, `tblcustomer_groups`).

- The **Account managers and groups** panel on a customer page lists who manages the customer and its groups. Staff with **Manage customers** (`customers.manage`) change both in one save. Only active staff can be account managers; a manager who is disabled later stays listed until someone removes them.
- A newly added account manager gets a bell notification. Managers who stay keep their first assignment date.
- **Customers → Groups** (`/admin/customers/groups`) adds, renames and deletes groups. Names are unique. Deleting a group needs typed DELETE and only removes the label: its customers stay.
- The customer list shows each customer's account managers and groups, and filters by group and by **Only customers I manage**.
- Being an account manager doesn't change who can open a customer. Access still comes from staff grants, the same as before.
- The import brings over groups (same-named legacy groups merge into one), memberships and account managers with their assignment dates. Memberships or managers whose customer or staff member wasn't imported are skipped and listed in the report.

API: `GET|POST /api/v1/customer-groups`, `PUT|DELETE /api/v1/customer-groups/{id}`, `PUT /api/v1/customers/{id}/assignments` (`group_ids` and `manager_ids`, both required lists). `GET /api/v1/customers` takes `group` and `manager` filters and includes `groups` and `managers`.
