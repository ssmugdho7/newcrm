# Customer accounts and contacts

Open **Customers** in the staff workspace (`customers.manage`). The page is laid out like the legacy one: counters, buttons, groups of customers (homes, businesses, past due, VIP, inactive), then the full table with sorting, page sizes, column choice, CSV export and bulk changes. The money counters, columns and filters need `sales.view`; the API refuses them otherwise.

- **Home or business** is the legacy "Residential" mark. **VIP** is a customer billed $25,000 or more on published invoices.
- **Inactive** (the legacy on/off switch) keeps every record, blocks portal sign-in for all of the account's contacts and ends their sessions.
- **Delete** needs typed DELETE and works only for a customer without projects, documents, tickets, files, appointments, expenses or orders, counting those in Trash. The API answers 409 for the others; in bulk they are left and counted.
- **The customer page** reads only the open tab (`?tab=`): profile, contacts, notes, statement, invoices, payments, proposals, credit notes, estimates, expenses, contracts, projects, tasks, tickets, files, appointments, reminders, calls and texts, map. The map opens in Google Maps, so no key is needed.
- **Contacts** (`/admin/customers/contacts`) lists every contact with their last sign-in. The primary contact is the chosen one, or else the account's first.
- **Import** (`/admin/customers/import`) takes a CSV of up to 2,000 customers with one contact each, with a check first. Contacts get no portal access and no email. A customer name or email that exists already is skipped.
- **Passwords:** staff type one, or email a link so the contact chooses their own (email wording "Invitation to the customer portal").
- **See the portal as this customer** (administrators only) opens a session of 30 minutes that can only read: `EnsureAccountActive` refuses every change. The administrator's own session waits in an httpOnly cookie and comes back with **Back to the CRM**, by opening a staff page, or when the time is up.
- **Left out on purpose:** the legacy ZIP download of a customer's invoices and estimates (each has its PDF, and the lists export), and the add-contact form's credit card fields.

API: `GET /api/v1/customers?details=1`, `GET customers/summary`, `GET customers/export`, `POST customers/bulk`, `POST customers/import`, `GET customers/{id}/overview`, `PUT customers/{id}/active`, `DELETE customers/{id}`, `GET contacts`, `GET contacts/export`, `DELETE customers/{id}/contacts/{contact}`, and `POST …/invite` and `…/visit`. Tests: `CustomerWorkspaceTest`.

`crm:complete-legacy-records` adds what the import left out, from a restored **copy** of the old database (`--dry-run` first): home or business, inactive accounts, website, service address, primary contact and last sign-ins. It only fills in what is empty here, so it is safe on the live CRM and can be repeated. Never run `crm:import-legacy` again.

Each contact also has its own portal rights, as in the legacy CRM: **Projects** (projects, tasks and milestones), **Invoices** (invoices and their payments), **Estimates** and **Support** (their own tickets). A site worker can follow a project without seeing what the account owes, and a bookkeeper can see invoices without opening tickets. The API enforces the rights on every portal list and detail route (`App\Support\PortalPermissions`); the portal menu only hides what the API would refuse. New contacts start with every right, like the legacy add-contact form. Contracts and proposals rights are kept from legacy data for when those portal pages exist. Shared files and visits are still visible to every contact on the account.

Switch **Allow customer portal access** off to block sign-in and revoke outstanding CRM sessions. Changing an email or setting a new password also revokes the contact's active sessions. These controls apply to the contact rather than the entire account. The portal derives account scope from the authenticated contact.

Open **Leads → Convert** to review the lead's prefilled account details. You can add a contact during conversion or add contacts later. Conversion creates exactly one customer per lead, links the records and marks the lead as won in the same transaction. Duplicate contact emails return a validation error and leave the lead unchanged. Opening the conversion link again opens the existing customer.

The migration adds service and billing addresses, account phone, a unique source-lead link, contact phone and title, and a per-contact portal access timestamp. Existing demo contacts remain eligible to sign in. Contacts that existed before per-contact rights keep every right.

## Online sign-up

Customers can create their own portal account, as in the old CRM, once an administrator installs **Customer sign-up** on **Admin → Add-ons**. While it is off, `/register` says online sign-up is closed and the sign-in page shows no link. The old `/authentication/register` address opens `/register`.

- **Who:** anyone, without signing in. The page asks for name, email, phone, street address, city, state, ZIP, portal language (English or Spanish) and a password typed twice; company is optional. The administrator can add a short note above the form.
- **Checks (in Laravel):** a valid, unused email (an email already used by staff or a contact gets "An account already uses this email. Sign in, or reset your password if you forgot it."), a phone number with at least 7 digits, a password of 12 to 72 characters typed the same twice. A hidden field catches form-filling robots: if it is filled, nothing is saved and the attempt is logged. Sign-ups are limited to 5 a minute and 20 an hour per visitor, and 60 an hour in total.
- **What it creates:** one customer account (named after the company, or the person when no company is given, with the address as both billing and service address) and its first contact, with every portal right and portal access on, like the old CRM. Accounts are active straight away and the customer lands in the portal signed in.
- **Side effects:** the customer gets the **Welcome after sign-up** email (wording editable under email wording, English and Spanish), every active administrator gets a bell notice "New customer sign-up: …" linking to the customer (and an email unless they turned emails off), and the customer's history records "registered".
- **Not ported:** the old reCAPTCHA (replaced by the hidden field and the limits) and birthday field.

API: `GET /api/v1/public/customer-signup` (whether it is on, and the note), `POST /api/v1/auth/register` (404 while off; answers like sign-in with a session token).

## Account managers and groups

These replace the legacy "customer admins" (`tblcustomer_admins`) and customer groups (`tblcustomers_groups`, `tblcustomer_groups`).

- The **Account managers and groups** panel on a customer page lists who manages the customer and its groups. Staff with **Manage customers** (`customers.manage`) change both in one save. Only active staff can be account managers; a manager who is disabled later stays listed until someone removes them.
- A newly added account manager gets a bell notification. Managers who stay keep their first assignment date.
- **Customers → Groups** (`/admin/customers/groups`) adds, renames and deletes groups. Names are unique. Deleting a group needs typed DELETE and only removes the label: its customers stay.
- The customer list shows each customer's account managers and groups, and filters by group and account manager (`?manager=me` still works).
- Being an account manager doesn't change who can open a customer. Access still comes from staff grants, the same as before.
- The import brings over groups (same-named legacy groups merge into one), memberships and account managers with their assignment dates. Memberships or managers whose customer or staff member wasn't imported are skipped and listed in the report.

API: `GET|POST /api/v1/customer-groups`, `PUT|DELETE /api/v1/customer-groups/{id}`, `PUT /api/v1/customers/{id}/assignments` (`group_ids` and `manager_ids`, both required lists). `GET /api/v1/customers` takes `group` and `manager` filters and includes `groups` and `managers`.
