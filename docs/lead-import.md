# Importing leads from a spreadsheet

Administrators import leads from a CSV file under **Leads > Import** (`/admin/leads/import`). This is separate from the one-time legacy CRM import in [legacy import](legacy-import.md).

- The first row names the columns. A **Name** column is required. Recognised columns are Name, Email, Phone, Company, Title, Website, Address, City, State, Zip, Country, Description (or Notes), Value and Tags. Common variants such as "Full name", "Phone number" or "Postal code" also work, and other columns are ignored. A [template](../frontend/public/lead-import-template.csv) is linked on the page.
- Comma and semicolon files both work, and so does Excel's UTF-8 or Windows encoding. The limit is 2,000 rows and 2 MB per file.
- Every lead gets the status, source and people chosen on the page: everyone chosen gets every lead. The importing administrator is recorded as the creator. Each person assigned gets one notification for the batch.
- Each row is checked with the same rules as the lead form. Rows with no name, a bad email, a value that isn't an amount, or an email that is already a lead (when "Skip duplicates" is on, the default) are skipped and listed with their row number.
- **Check file** runs the same checks without saving anything. **Import leads** saves the valid rows in one transaction. The file stays in the form after a check, so importing it is one more click.

API: `POST /api/v1/leads/import`, with multipart fields `file`, `status`, `source`, and optionally `assignee_ids[]` (or a single `assigned_to`), `skip_duplicates` and `dry_run`. Only administrators (`manage-crm`) can call it.

Run `php artisan test --filter=LeadImportTest` in `backend/`.
