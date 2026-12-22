# Leads and customers

## Add a lead
Page: /admin/leads/new
Also: new inquiry prospect create lead
1. Open **Leads** and press **New lead**.
2. Fill in the name and contact details, then the status, source and assigned staff (one person or several).
3. Press **Create lead**.

Tick **Public lead** if every staff member should see it. The people you assign get a notice.

## Follow up on a lead: status, notes, calls and reminders
Page: /admin/leads
Also: update lead pipeline board stage change status drag kanban edit lead log call
1. Open **Leads** and open the lead.
2. Change the **Status**, press **Edit details**, write a note under **Notes**, use **Log a call** under **Calls**, or add a follow-up under **Reminders**.

On the Leads page, **Board** shows the leads as columns. Drag a card to another column, or use **Move to**, to change its status.

## Assign a lead to someone, or to several people
Page: /admin/leads
Also: reassign lead change assignee owner give lead salesperson multiple staff unassign
1. Open the lead and find **Assigned to**.
2. Press **Change** (or **Assign**), tick everyone who should work on it, and press the **×** next to a name to take that person off.
3. Press **Save**. The people you added get a notice.

Everyone assigned can open and update the lead.

## Turn a lead into a customer
Page: /admin/leads
Needs: customers.manage
Also: convert won
1. Open the lead and press **Convert to customer**.
2. Check the account details. You can add a contact at the same time.
3. Save. The lead is marked as won and linked to the new customer.

## Import leads from a spreadsheet
Page: /admin/leads/import
Needs: admin
Also: csv excel upload many leads bulk
1. Save the spreadsheet as CSV. The first row names the columns, and a Name column is required.
2. Open **Leads** and press **Import**. **Download a template** shows the columns.
3. Choose the file, the status, the source and who gets the leads. Everyone you tick gets every lead in the file.
4. Press **Check file** to see which rows would be skipped, then **Import leads**.

Up to 2,000 leads and 2 MB per file.

## Change the lead statuses and sources
Page: /admin/lead-settings
Needs: admin
Also: pipeline stages rename add status source colour
1. Open **Settings > Lead statuses and sources**.
2. Add, rename or recolour a status or source and save it.

Won and Lost always exist. A status or source that any lead uses can't be removed.

## Put a lead form on the website
Page: /admin/lead-forms
Needs: admin
Also: web to lead embed contact form capture facebook lead ads
1. Open **Settings > Lead forms** (or **Leads > Web forms**) and press **New form**.
2. Choose where the leads come from, the status, source and who gets them (one person or several), and which fields to ask for. Save it.
3. Open the form and copy the **Public link**, or the **Embed code for your website**.

Each submission becomes a lead. Untick **Accept submissions** to pause a form. Facebook lead ads also need Facebook connected under **Settings > Add-ons and connections**.

## Add a customer
Page: /admin/customers/new
Needs: customers.manage
Also: new customer account client create
1. Open **Customers** and press **New customer**.
2. Type the name, main phone, billing address and service address, and save.
3. On the customer's page, press **Add contact** to add the people there.

## Give a customer access to the portal
Page: /admin/customers
Needs: customers.manage
Also: portal login log in locked out contact password client sign in rights invite spanish language
1. Open the customer and press **Add contact**, or **Edit** next to a contact.
2. Type their name and email, set a password of at least 12 characters, and tick **Allow customer portal access**.
3. Tick what they can see: Projects, Invoices, Estimates, Support, Contracts, Proposals.
4. Save, then tell them the password yourself. The CRM does not email it. They can also use **Forgot password?** on the customer sign-in page.

**Portal language** switches their portal and emails to Spanish.

## Edit a customer or turn off a contact's access
Page: /admin/customers
Needs: customers.manage
Also: change address phone email block contact disable portal
Open the customer. **Edit customer** changes the account details. **Edit** next to a contact changes that person. Untick **Allow customer portal access** to sign them out and block sign-in at once.

## Sort customers into groups and set account managers
Page: /admin/customers/groups
Needs: customers.manage
Also: customer groups segment category account manager owner
1. Open **Settings > Customer groups** (or **Customers > Groups**) and add the group.
2. Open a customer, find **Account managers and groups**, make your choices and press **Save account managers and groups**.

The Customers page can filter by group or by **Only customers I manage**.

## See or print a customer's account statement
Page: /admin/customers
Needs: sales.view
Also: balance owed history statement pdf
Open the customer and press **Statement**. Choose the dates, then print it or save it as a PDF from the print window. Drafts and void documents are left out.

## Let customers sign up by themselves
Page: /admin/addons
Needs: admin
Also: registration create account online self sign-up register
Open **Settings > Add-ons and connections**, find **Customer sign-up** under Optional features and install it (or uninstall it to close sign-up). A **Create an account** link then shows on the customer sign-in page. Administrators get a notice for each new sign-up.

## Add tags or custom details to a record
Page: /admin/customers
Also: tags labels custom fields more details property address gate code apn
Records such as customers, projects, tasks, estimates, invoices, contracts and tickets have a **Tags** panel (**Edit tags**). Lists can be filtered by tag. Customers never see tags.
Extra details show under **More details** (**Edit details**). An administrator chooses which details exist under **Settings > Custom fields**.

## Add or change custom fields
Page: /admin/custom-fields
Needs: admin
Also: extra fields new field form more information
1. Open **Settings > Custom fields** and use **Add a field**.
2. Give it a name, choose the record it is on and its kind (for a list, one choice per line).
3. Tick whether customers see it in their portal, or whether it is sensitive.
4. Press **Add field**. It shows on each record under **More details**.
