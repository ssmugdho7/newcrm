# Team, files and settings

## Invite a staff member and choose what they can open
Page: /admin/staff
Needs: admin
Also: add employee user permissions role access administrator new teammate grant
1. Open **Settings > Staff and permissions** and open **Invite a staff member**.
2. Type their name and work email, and choose Staff or Administrator.
3. For Staff, tick each feature they need, and press **Send invite**. They get an email to choose a password.

To change someone later, open their card, change the ticks and press **Save changes**.

## Remove a staff member's access
Page: /admin/staff
Needs: admin
Also: deactivate disable fire left company block user
Open **Settings > Staff and permissions**, open the person, turn off **Account active** and press **Save changes**. They are signed out everywhere at once. Their records stay.

## See hours, pay and staff details
Page: /admin/team
Needs: hr.manage
Also: payroll salary rate employee ssn bank export hours
Open **Team > Team and payroll**. Choose the pay period to see hours and estimated pay, and press **Export CSV** for the payroll provider. Open a person for their job title, rate, private details and notes. Hours come from the timesheet. The CRM doesn't make payslips.

## See how long staff use the CRM
Page: /admin/team/activity
Needs: hr.manage
Also: active time idle last seen activity
Open **Team > Active time** and choose the dates. It shows active time, days, idle times and when each person was last seen. Everyone sees their own time on Your profile.

## Review job applicants
Page: /admin/applicants
Needs: hr.manage
Also: recruitment hiring application resume candidate job form
Open **Team > Job applicants**. **Open the form** shows the public form, and its address is the link to share. Open an applicant to read the answers and resume, and set the status, rating and notes.

## Share a file with a customer
Page: /admin/files
Needs: files.manage
Also: upload document customer files dropbox google drive link
1. Open **Files and guides > Files** and choose the customer.
2. Upload the file and tick **Share with this customer account**, or use **Add a Dropbox or Google Drive link**.
3. To choose who sees it, press **Sharing** on the file: nobody, everyone there, or some contacts.

## Keep shared team files, logos and brochures
Page: /admin/media
Also: media library folder upload picture public link
1. Open **Files and guides > Media**. Press **New folder** and choose who can see it: only you, all staff, or public links.
2. Open the folder and press **Upload files**, or drop files on the page. Up to 10 MB each.
3. Right-click a file, or press its more actions button, to rename, move, copy its link or delete it.

Files outside a folder are yours alone.

## Read or write training manuals
Page: /admin/training
Also: training guide manual book article how to video
Open **Files and guides > Training** and open a book, or search. With "Manage training manuals", use **New book** and **New article**. The book decides who can read it. YouTube and Vimeo links can be shown as videos.

## Write help articles for customers
Page: /admin/knowledge-base
Needs: knowledge_base.view
Also: knowledge base help center faq article
Open **Files and guides > Knowledge base**. With "Manage the knowledge base", press **New article**, choose the group, write it and keep **Published** ticked. **Staff only** hides it from customers.

## Sort help articles into groups
Page: /admin/knowledge-base/groups
Needs: knowledge_base.manage
Also: knowledge base groups category hide
Open **Settings > Knowledge base groups**. Add, rename or hide a group. A hidden group hides all its articles from customers.

## Look up supplier links and phone numbers
Page: /admin/links
Also: bookmarks websites suppliers contacts
Open **Files and guides > Links** and search. Use **Add a link** to add a website, phone or email. Tick **Only I can see it** to keep it private.

## Work out materials
Page: /admin/calculators
Also: calculator square feet roofing squares concrete paint drywall
Open **Files and guides > Calculators** and choose area, roofing, concrete, paint or drywall. Inside an estimate or invoice, the **Calculators** button does the same and can add the result as a line.

## Change the logo, brand name, colors or sign-in pictures
Page: /admin/appearance
Needs: admin
Also: upload logo favicon browser icon theme branding contract logo dark mode logo tagline powered by
1. Open **Settings > Appearance**.
2. Under **Logos and browser icon**, choose the files: Logo, Logo for dark mode, Contract logo and Browser icon. JPEG, PNG or WebP, up to 1.5 MB each. If you picked the wrong one, press the **×** next to it.
3. Change the colors, brand name or sign-in images if you like, and look at **Live preview**.
4. Press **Publish appearance**. Nothing changes until you do.

A picture that is already live shows under its field as **In use now**. **Remove** takes it off right away. The logo printed on invoices is separate: **Settings > Sales settings > Company details**.

## Choose which file types people can upload
Page: /admin/upload-types
Needs: admin
Also: file uploads attachments pdf extension allowed blocked upload refused
Open **Settings > File uploads**, tick the types to allow, and press **Save file types**. It applies to customer files, project files, attachments, tickets and team chat.

## Change the wording of emails to customers
Page: /admin/email-templates
Needs: admin
Also: email template invoice email text spanish subject
1. Open **Settings > Email wording** and choose the email. Switch between English and Spanish at the top.
2. Change the subject and message. Fields such as {contact_name} are filled in when it goes out.
3. Press **Preview**, then **Save wording**. **Reset to standard wording** goes back.

## Connect a service such as Twilio, Square, Google or Facebook
Page: /admin/addons
Needs: admin
Also: add-ons api key integration telegram connect ai help assistant claude
1. Open **Settings > Add-ons and connections** and find the service.
2. Press **Connect** and follow the numbered steps. The first one links to where the keys are.
3. Paste the keys, type your CRM password and press **Save and test**.

The CRM checks each connected service every day and tells administrators if one stops working. Never send keys to anyone in chat.

## Get alerts in Telegram
Page: /admin/telegram
Needs: admin
Also: telegram bot group notify new lead payment
Open **Settings > Telegram alerts**. Add the bot to your group, press **Look for chats**, choose the chat, tick what to send and press **Save alerts**. **Send test** checks it. The bot's token is added under **Settings > Add-ons and connections**.

## Show a notice or useful links to all staff
Page: /admin/addons
Needs: admin
Also: workspace notice quick resources handbook link
Open **Settings > Add-ons and connections**. **Workspace notice** shows a message on every overview, and **Quick resources** adds a page with up to two links. Install the feature, fill it in and save.

## Manage company mailboxes
Page: /admin/hosting
Needs: admin
Also: hosting bluehost email account forwarder cpanel mailbox password
Install **Bluehost mail tools** under **Settings > Add-ons and connections** first. Then **Settings > Hosting** creates mailboxes, changes their passwords and storage, and adds forwarders. Deleting a mailbox removes its mail for good.

## What customers can do in the portal
Also: customer portal client view what can customers see pay sign
Customers sign in on the customer sign-in page. Depending on the rights ticked on their contact, they can follow projects, read and pay invoices, read estimates, sign contracts and proposals, share files, open support tickets, order from the store, and read help articles. They can switch the portal to Spanish on their profile. They never see internal notes, tags, tasks that aren't published, or other customers.

## What the CRM can't do
Also: missing feature not available request
These are not in the CRM: payslips and tax tables, live GPS tracking of crews, chat with customers (they use support tickets), picture messages by text, card refunds (use Square), and more than one currency. If you need something the CRM doesn't have, tell your administrator.
