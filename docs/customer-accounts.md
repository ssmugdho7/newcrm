# Customer accounts and contacts

Open **Customers** in the staff workspace as an administrator. Search by name or main phone. Open an account to edit its details or manage individual contacts. Each contact has its own sign-in email and password. The CRM does not send invitations or passwords. Set the password using the approved onboarding process before enabling customer access.

Switch **Allow customer portal access** off to block sign-in and revoke outstanding CRM sessions. Changing an email or setting a new password also revokes the contact's active sessions. These controls apply to the contact rather than the entire account. The portal derives account scope from the authenticated contact.

Open **Leads → Convert** to review the lead's prefilled account details. You can add a contact during conversion or add contacts later. Conversion creates exactly one customer per lead, links the records and marks the lead as won in the same transaction. Duplicate contact emails return a validation error and leave the lead unchanged. Opening the conversion link again opens the existing customer.

The migration adds service and billing addresses, account phone, a unique source-lead link, contact phone and title, and a per-contact portal access timestamp. Existing demo contacts remain eligible to sign in. Customer account and contact scope are separate from the legacy per-module grants. Customer deletion, invitation and password-reset delivery, configurable grants, data import, and legacy custom-field migration remain separate parity work.
