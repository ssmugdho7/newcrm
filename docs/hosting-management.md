# Hosting administration

**Settings → Hosting** manages the connected Bluehost cPanel account through UAPI.

| Area | CRM actions |
| --- | --- |
| Mailboxes | List addresses and storage use, create an address, change its password, set its quota, or permanently delete it. |
| Forwarders | Choose a hosted domain, list its address forwarders, add address-to-address forwarding, or remove one forwarding destination. cPanel continues to manage script and system forwarders. |
| Domains | View the primary domain, addon domains, subdomains and aliases returned by cPanel. |

## Connect Bluehost

1. The backend operator sets `CPANEL_ORIGIN` to the exact HTTPS origin for the approved cPanel host, for example `https://server.example.net:2083`. The Smart Choice Bluehost panel inspected for this project was `https://cs111.bluehost.com:2083`. Confirm the correct origin per environment.
2. Create an expiring API token in **cPanel → Security → Manage API Tokens** using the account that owns the hosted domains.
3. Open **Admin → Add-ons → Integrations → Bluehost mail tools**. Enter the cPanel username and token, then choose **Verify and install**. The CRM confirms the domain list before saving credentials and installing the required connection module. The installed module adds **Hosting** to the sidebar.

The CRM stores the token in an encrypted database column under Laravel's `APP_KEY` and excludes it from the API response. Changing the approved origin requires reconnecting so a saved token is never sent to a different host. A failed credential check leaves the existing connection intact. Disconnecting clears the stored token and leaves Bluehost configuration in place. Revoke the token in cPanel as part of decommissioning or rotation.

## Operation boundaries

- Laravel permits hosting access to CRM administrators. The browser submits to Next.js using the normal staff session. Only Laravel contacts the approved UAPI origin. It enforces HTTPS, disables redirects and uses bounded timeouts. It exposes specific application routes instead of forwarding arbitrary cPanel operations.
- Password requests send the password in the form body. The service does not store mailbox passwords, forward upstream bodies, or log secrets. Successful changes log the CRM actor, operation and affected address. Use the configured Laravel log destination to retain those events.
- Type `DELETE` to remove a connection, mailbox or forwarder. cPanel mailbox deletion removes the mailbox and stored messages. The CRM Trash does not control Bluehost data.
- If a request times out, reload the relevant list before retrying. The provider may have applied the change before the connection ended.
- On staging, confirm the backend host can reach port 2083 over TLS. After connecting a staging token, verify domains and mailbox reads first. Confirm create, password reset, quota, forwarding and deletion against a dedicated disposable mailbox and destination. No live hosting changes were made during CRM development.

## Provider reference

- [cPanel API tokens](https://api.docs.cpanel.net/cpanel/tokens)
- [cPanel domain inventory](https://api.docs.cpanel.net/specifications/cpanel.openapi/domain-information)
- [cPanel mailbox operations](https://api.docs.cpanel.net/specifications/cpanel.openapi/email-accounts)
- [cPanel forwarder operations](https://api.docs.cpanel.net/specifications/cpanel.openapi/email-forwarding)
- [cPanel mailbox creation over POST](https://support.cpanel.net/hc/en-us/articles/12114109896471-Is-there-a-log-for-when-an-email-account-was-added-or-deleted)
- [cPanel password changes over POST](https://support.cpanel.net/hc/en-us/articles/4413844628503-Where-is-the-email-account-password-change-log)

Run `php artisan test --filter HostingManagementTest` from `backend` for the simulated cPanel lifecycle, secret handling and access checks.
