# Add-ons and integrations

Open **Admin → Add-ons** as a CRM administrator. The Integrations view shows providers that require setup. The Modules view lists installable features and their dependencies. Both views support search and status filters. The old `/admin/sc_addons` path opens the new page.

| Module | Setup | What installation adds |
| --- | --- | --- |
| Quick resources | Configure the title, introduction and up to two HTTPS links | A staff resources page and sidebar link |
| Workspace notice | Configure the title, message and style | A notice on the staff overview |
| Bluehost mail tools | Enter cPanel username and API token, then select **Verify and install** | The Hosting workspace for mailboxes, forwarders and domains |
| Bluehost cPanel connection | Installed automatically by Bluehost mail tools | The cPanel connection required by the mail tools |

Bluehost setup verifies the credentials with a read-only hosted-domain request before writing anything. It then saves the encrypted token and activates the module and its dependencies in one transaction. Use **Test connection** to verify saved credentials. The API token is write-only in the CRM. The API and sidebar restrict Hosting to administrators with the module installed. See [Hosting setup](hosting-management.md).

The catalogue shows which dependencies are installed and which add-ons need them. Uninstall uses the typed confirmation `DELETE`. The CRM blocks uninstalling a dependency while an installed module needs it. Uninstalling the parent stops its features and preserves settings. An unused dependency can then be removed separately. Bluehost mailboxes and forwarding remain on Bluehost. Use **Disconnect** in Hosting to erase saved credentials and revoke the token in cPanel if it should no longer be usable.

Add reviewed module code and a manifest to a normal deployment. Define dependencies in `AddonRegistry.php`, put authorization and activation checks at each runtime entry point, and validate fields in Laravel. Paid and provider-specific legacy integrations need an actual port before they appear in this catalogue.
