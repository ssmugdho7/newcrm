# Leads and customers

## Add a lead
Page: /admin/leads/new
Also: new inquiry prospect create lead
1. Open **Leads** and press **New lead**.
2. Fill in the name and contact details, then the status, source and assigned staff (one person or several). Administrators see a **+** beside the status and the source.
3. Press **Create lead**.

Tick **Public lead** if every staff member should see it. The people you assign get a notice.

## Find your way around the Leads page
Page: /admin/leads
Also: list counters filter columns export excel csv bulk change several leads junk spam lost board kanban pipeline
The buttons on top count the leads: **Current leads** (everything but lost and junk), **My leads**, and each status. Press one to see only those. The **Status** in each row saves as soon as you choose another one.
- **Show as a board** draws a column per status. Drag a card to another column, or use **Move to**.
- **Filters** finds leads by source, person, tag, place, value or date. **Columns** and **Export** work as on the other lists.
- Tick several leads and press **Change selected** to give them a status, source, people or tags, make them public or private, or mark them as junk.

Junk leads stay out of the list and the counters. Searching by name still finds them.

## Follow up on a lead: status, notes, calls and reminders
Page: /admin/leads
Also: update lead change status edit lead log call contacted last contact files tasks proposals junk lost print activity
1. Open **Leads** and open the lead. The list at the side (a row you can swipe on a phone) has its profile, proposals, tasks, files, reminders, notes, appointments, calls and activity.
2. Choose another **Status** at the top; it saves by itself. **Edit details** changes the rest.
3. Write under **Notes**. Tick **I got in touch with this lead** to set the last contact too. You can edit or delete your own notes.
4. Log a call under **Calls and texts**, add a follow-up under **Reminders**, or write what happened under **Activity**.

**More** has **Mark as lost**, **Mark as junk**, printing and deleting.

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
Also: convert won copy notes fields
1. Open the lead and press **Convert to customer**.
2. Check the account details. You can add a contact at the same time, copy the lead's notes, and choose where the lead's own fields go.
3. Save. The lead is marked as won and linked to the new customer. Its files and tasks move along.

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

Or stay on the lead: the **+** beside **Status** and **Source** adds one or changes a name, and what you typed stays.

Won and Lost always exist. A status or source that any lead uses can't be removed.

## Put a lead form on the website
Page: /admin/lead-forms
Needs: admin
Also: web to lead embed contact form capture facebook lead ads
1. Open **Settings > Lead forms** (or **Leads > Web forms**) and press **New form**.
2. Choose where the leads come from, the status, source and who gets them (one person or several), and which fields to ask for. Save it.
3. Open the form and copy the **Public link**, or the **Embed code for your website**.

Each submission becomes a lead. Untick **Accept submissions** to pause a form. Facebook lead ads also need Facebook connected under **Settings > Add-ons and connections**.

## Find your way around the Customers page
Page: /admin/customers
Needs: customers.manage
Also: list counters balance vip past due homes businesses filter columns export excel csv bulk primary contact
The cards on top count the active customers, what was billed, what is still owed, the active projects and the contacts who signed in today. Press one to see those customers. The buttons under them show **Homes**, **Businesses**, **Past due**, **VIP** (billed $25,000 or more) and **Inactive**.
- **Filters** finds customers by group, account manager, city or ZIP, date, or what they have, such as an unpaid invoice.
- **Columns** adds balances, addresses, managers, tags and your own custom fields. The CRM remembers your choice.
- **Export** saves the list for Excel or Google Sheets.
- Tick several customers and press **Change selected** to make them active or inactive, set their groups, export or delete them.
- **Contacts** lists every person of every customer, with their last sign-in.

## Add a customer
Page: /admin/customers/new
Needs: customers.manage
Also: new customer account client create website home business
1. Open **Customers** and press **New customer**.
2. Type the name. Phone, website, home or business, groups, billing address and service address are optional. Save.
3. On the customer's page, open **Contacts** and press **Add contact** to add the people there. The first one is the primary contact, shown on the list.

## Import customers from a spreadsheet
Page: /admin/customers/import
Needs: customers.manage
Also: csv excel upload many customers bulk add list
1. Open **Customers** and press **Import customers**.
2. Save your spreadsheet as CSV. It needs a Name or Company column. **Download a template** shows the columns.
3. Choose the file and press **Check file**. The CRM says how many are ready and why rows are skipped.
4. Press **Import customers**. The contacts come without portal access, and nobody gets an email.

## What is on a customer's page
Page: /admin/customers
Needs: customers.manage
Also: customer profile tabs invoices payments estimates proposals contracts projects tasks files tickets map notes reminders calls
Open a customer. The top shows what was billed, paid and is still owed, with **New invoice**, **New estimate** and **Statement**. The list at the side (a row on a phone) opens the profile, contacts, notes, invoices, payments, proposals, estimates, expenses, contracts, projects, tasks, tickets, files, appointments, reminders, calls and texts, and a map of the address. Each has a button to add the next one.

## Give a customer access to the portal
Page: /admin/customers
Needs: customers.manage
Also: portal login log in locked out contact password client sign in rights invite spanish language link email
1. Open the customer, then **Contacts**. Press **Add contact**, or **Edit** in the menu next to a contact.
2. Type their name and email and tick **Allow customer portal access**.
3. For a new contact, tick **Email a link so they choose their own password**. Or type a password of at least 12 characters and tell them yourself: the CRM does not email it.
4. Tick what they can see: Projects, Invoices, Estimates, Support, Contracts, Proposals. Save.

For a contact who is already there, the menu next to their name has **Email a password link**. They can also use **Forgot password?** on the customer sign-in page. **Portal language** switches their portal and emails to Spanish.

## See the portal the way a customer sees it
Page: /admin/customers
Needs: admin
Also: login as client view as customer impersonate preview portal check
Open the customer and press **More**, then **See the portal as this customer**. Or choose one person under **Contacts**. You can look at everything, but nothing can be changed, signed or sent. Press **Back to the CRM** when you are done. It closes by itself after 30 minutes.

## Edit a customer, turn one off or delete one
Page: /admin/customers
Needs: customers.manage
Also: change address phone email block contact disable portal inactive deactivate remove customer
Open the customer. **Edit customer** changes the account details. Under **Contacts**, **Edit** changes one person and **Delete** removes them. Untick **Allow customer portal access** to sign someone out and block sign-in at once.
- **Make inactive** (under **More**, or the switch on the list) keeps every record but stops all of the customer's contacts from signing in.
- **Delete** works only for a customer without projects, documents or other records. Make the others inactive.

## Sort customers into groups and set account managers
Page: /admin/customers/groups
Needs: customers.manage
Also: customer groups segment category account manager owner add rename new group on the form
1. Tick the groups when you add a customer or press **Edit customer**. **Add group** beside them makes a new one or changes a name. **Settings > Customer groups** (or **Customers > Groups**) has the whole list.
2. For the account managers, open a customer, find **Account managers and groups**, make your choices and press **Save account managers and groups**.

**Filters** on the Customers page finds customers by group or account manager. To set the groups of many customers at once, tick them and press **Change selected**.

## See or print a customer's account statement
Page: /admin/customers
Needs: sales.view
Also: balance owed history statement pdf email send aging late
Open the customer and press **Statement**. Choose the dates and press **Show**. Then **Print** it, save the **PDF** or press **Email** to send it with the PDF to the contacts you choose. It also shows how late the open invoices are. Drafts and void documents are left out.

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
