# Sales, contracts and solar

## Create and send an estimate or invoice
Page: /admin/sales/new
Needs: sales.manage
Also: quote bill new invoice estimate send to customer email long description unit optional line sale agent terms
1. Open **Sales > Estimates** or **Sales > Invoices** and press **New estimate** or **New invoice**. A customer's page and a project's page have the button too.
2. Find the customer. The addresses, notes and terms fill in by themselves, and you can change them here.
3. Add the lines, each with a long description and a unit if you like. **Add from price list** adds saved items, and **Calculators** works out materials. Tick **Optional** for something the customer may leave out, and untick **Count it in the total** to show its price without adding it.
4. Set the taxes, discount, dates or payment schedule if you need them.
5. Press **Save and send**, choose who gets it and press **Send**. **Save draft** keeps it for later.

To make it ready without an email, open it and choose **More > Mark as sent**, then **More > Copy link**.

## Change an estimate or invoice after it was sent
Page: /admin/invoices
Needs: sales.manage
Also: edit sent invoice wrong amount correct mistake void cancel delete copy duplicate
Open it and press **Edit**. The customer sees the new version on the same link as soon as you save, and the history keeps who changed it. An invoice can't go below what was already paid.
- An estimate the customer accepted is locked. Choose **More > Take the answer back**, or, when it was signed, an administrator chooses **More > Clear signature**.
- **More > Withdraw it (void)** cancels a document that has no payments. Drafts can be deleted instead.
- **More** also copies it for another job.

## See whether a customer accepted an estimate
Page: /admin/estimates
Needs: sales.view
Also: accept sign signature decline approve estimate online answer
The customer opens the link in the email or their portal, reads the estimate, types their name, draws a signature and accepts it, or declines it. You get a notice, and the estimate shows the signature with the date. If they answer by phone or on paper, staff with "Manage sales and finance" choose **More > Mark as accepted** or **More > Mark as declined**. Nobody can accept an estimate after its expiry date.

## Turn an estimate into an invoice
Page: /admin/estimates
Needs: sales.manage
Also: convert estimate accepted project
Open the sent estimate and press **Convert to invoice**. The new invoice is a draft with the same lines. Check it, then send it. **More > Convert to project** starts a project with the customer and the lines as its scope.

## Ask for a down payment or split an invoice into payments
Page: /admin/sales/new
Needs: sales.manage
Also: deposit instalment payment schedule progress payment due now
While writing the estimate or invoice, tick **Split into instalments** under **Payment schedule**. Give each part a label, a fixed amount or a percentage, and the days after the issue date it is due (0 means due the same day). The invoice then shows what is due now.

## Record a payment
Page: /admin/invoices
Needs: sales.manage
Also: paid check cash zelle bank transfer receive money partial
1. Open the invoice and press **Record payment**.
2. Type the amount and the date received, choose the method, and add a reference such as the check number.
3. Press **Save payment**.

To fix a mistake, remove the payment and record it again. Card payments a customer makes online are added by themselves.

## See every payment and print a receipt
Page: /admin/payments
Needs: sales.view
Also: payments received list receipt pdf export money collected
Open **Sales > Payments**. **Filters** narrows by method and dates, and the line under the title adds up what is listed. **Receipt** opens a PDF receipt for the customer. **Export** gives an Excel file.

## See who owes money
Page: /admin/invoices
Needs: sales.view
Also: overdue unpaid awaiting payment outstanding balance
Open **Sales > Invoices**. The amounts on top show what is **Outstanding**, **Past due** and **Paid**; press one to list those invoices. On an overdue invoice, **Send overdue notice** emails the customer, and **More > Pause overdue reminders** stops the automatic ones. **Finance > Reports** shows the balances by how late they are and the customers who owe the most.

## Find, sort and export estimates and invoices
Page: /admin/estimates
Needs: sales.view
Also: list search filter status year sale agent export excel csv columns counters
The counters on top show how many are in each status. Press one to list them. **Filters** narrows by status, year, sale agent, dates and total, and **Save filter** keeps a set for next time. Press a column's name to sort. **Export** gives an Excel file or prints the list, and **Columns** shows or hides columns.

## Send an invoice again, share its link or download the PDF
Page: /admin/invoices
Needs: sales.view
Also: resend email customer link print pdf download
Open the document. **Send to email** sends it again (this needs "Manage sales and finance"), **View as customer** opens the page the customer sees without signing in, **More > Copy link** copies that link, and the PDF menu has **View PDF** and **Download PDF**.

## Keep tasks, notes and files on an estimate or invoice
Page: /admin/invoices
Needs: sales.manage
Also: attachment task note reminder admin note invoice estimate
Open it and use the tabs under the document: **Attachments**, **Tasks**, **Notes**, **Reminders** and **Emails and history**. The project, the sale agent and the **Admin note** are under **For the office**; the customer never sees that note.

## Make an invoice repeat
Page: /admin/sales/new
Needs: sales.manage
Also: recurring monthly subscription repeat invoice
On the invoice form, set **How often** under **Repeat this invoice**, and an end date if there is one. After you send it, a new draft is made on each date for you to review and send. **More > Stop repeating** on the invoice ends it.

## Give a customer credit
Page: /admin/credit-notes
Needs: sales.manage
Also: credit note refund reduce overpaid
1. Open **Sales > Credit notes**, press **New credit note**, fill it in and send it, or choose **More > Mark as sent**.
2. On the credit note, find **Use this credit**, choose the invoice and the amount, and press **Apply credit**.

A card refund is made in Square itself. Then remove the payment here.

## Keep a price list
Page: /admin/sales/items
Needs: sales.view
Also: items products services saved prices import csv
Open **Sales > Price list**. With "Manage sales and finance" you can use **Add an item**, change prices, sort items into groups, or use **Import from a file** for a CSV. Changing a price never changes documents already written.

## Change tax rates, invoice numbers, company details or how PDFs look
Page: /admin/sales/settings
Needs: admin
Also: sales settings company address logo on invoice tax numbering prefix footer license pdf layout
1. Open **Settings > Sales settings**.
2. **Company details** holds the name, address, phone, tax ID and the logo printed on PDFs (PNG or JPEG, up to 300 KB).
3. **PDF layout** sets the paper, text size, colour and footer. **Tax rates**, **Document numbers** and **Usual notes and terms** are on the same page.
4. Save each section with its own button.

Staff with "Manage sales and finance" can see this page, but only administrators change it.

## Take card payments online
Page: /admin/addons
Needs: admin
Also: square credit card pay online payment link
Card payments go through Square. Open **Settings > Add-ons and connections**, find **Card payments (Square)** and press **Connect**, or **Test connection** if it is connected. Customers then get a card form on their unpaid invoices, in the portal and on the invoice link.

## Write a contract and get it signed
Page: /admin/contracts/new
Needs: sales.manage
Also: agreement signature e-sign sign online send for signature contract make create draft fill in template
1. Open **Sales > Contracts** and press **New contract**. A customer's page and a project's page have the button too.
2. In **Contract information**, find the customer and fill in the subject, value, type and dates, then the company's own fields under **More details**. Pasting a full address fills in the property's street, city, state and ZIP.
3. Open **Templates**, choose one and press **Replace the text**, or write under **Content**. The toolbar has text styles, colors, pictures, links and YouTube or Vimeo videos. The names and amounts from the details show in the text at once, marked, and change with them. **Insert field** adds another one.
4. The yellow note above the text lists what is still empty. Press a name there to go and fill it in.
5. Press **Save contract**, then **Send for signature**. Choose who gets it, add a message if you like and press **Send**.

The customer reads it, types their name and draws their signature, and their initials where the text asks for them. You get a notice. To make it ready without an email, choose **More > Mark as sent** and then **More > Copy link**.

## See a contract as the customer before sending it
Page: /admin/contracts
Needs: sales.view
Also: preview draft customer view digital pdf before sending check
Save the contract, then press **Preview as customer**. It shows the text, the attachments and the signing form as the customer will get them, and **View PDF** shows the printed copy. Nothing is sent. Once it is sent, **View as customer** opens the customer's own link.

## Choose who works on a contract and who can open it
Page: /admin/contracts
Needs: sales.manage
Also: assign employee staff access private restrict contract responsible
Open the contract, and under **Contract information** choose the people in **Assigned staff**. They get a notice and hear when the customer signs or comments. Tick **Only the assigned staff, whoever wrote it and administrators can open this contract** to hide it from everyone else on the team.

## Plan milestones and bill a contract in steps
Page: /admin/contracts
Needs: sales.manage
Also: milestone progress stage step deposit invoice contract balance left to invoice
1. Open the contract and its **Milestones** tab. Press **New milestone** and give it a name, a date and the amount to bill.
2. Tick a milestone when it is done.
3. Press **Create invoice** beside a milestone. The invoice opens with its name and amount filled in.
4. The **Invoices** tab shows what was invoiced, what was paid and what is left. You can add an invoice the customer already has.

## Add exhibits, a warranty or photos to a contract
Page: /admin/contracts
Needs: sales.manage
Also: exhibit attach warranty photos insurance permit document picture contract file
Open the contract's **Attachments** tab, add the file, choose what it is under **What is it?** and share it with the customer. The customer then sees it under the text where they sign, and the PDF lists it. After they sign, that file can't be changed.

## Find, sort and export contracts
Page: /admin/contracts
Needs: sales.view
Also: list contracts expired expiring filter export excel csv columns charts total value by type
The counters on top show how many contracts are active, expired, about to expire (7 days) or new. Press one to list them; a bar in the charts lists that type. **Filters** narrows by status, signature, type, year, dates and value, and **Save filter** keeps a set for next time. Press a column's name to sort. **Export** gives an Excel file or prints the list, and **Columns** shows or hides columns, the company's own fields included. A red edge marks a contract past its end date that nobody signed.

## Change a contract after it was sent or signed
Page: /admin/contracts
Needs: sales.manage
Also: edit signed contract void clear signature amend copy renew mark as signed paper
- **Not signed yet**: open it, change it and press **Save contract**. The customer sees the new text on the same link.
- **Signed**: the type, project, description and the company's own fields can still change. To change the text, an administrator chooses **More > Clear signature**, which takes it back to draft.
- **Signed on paper**: **More > Mark as signed**. Attach the scan under **Attachments**.
- **New term or price**: open **Renewal history** and press **Renew contract**.
- **Same contract for someone else**: **More > Copy contract**.
- **No longer valid**: **More > Withdraw it (void)**.

## Keep tasks, notes and files on a contract
Page: /admin/contracts
Needs: sales.manage
Also: contract attachment task note reminder comment convert to project
Open the contract and use its tabs: **Attachments**, **Comments** (the customer reads these), **Tasks**, **Notes** and **Reminders** (staff only), and **Emails and views**, which shows when the customer opened it. **More > Convert to project** starts a project with its customer and details.

## Add or rename contract types
Page: /admin/contracts/types
Needs: sales.manage
Also: contract type kind category roofing solar
Open **Sales > Contracts** and press **Contract types**, or press **+** beside the type while writing a contract. Deleting a type keeps its contracts, without a type.

## Write a proposal
Page: /admin/proposals/new
Needs: sales.manage
Also: offer quote lead customer accept proposal
1. Open **Sales > Proposals** and press **New proposal**. Choose a customer or a lead, and fill in the subject and dates. After the **Open until** date nobody can accept it.
2. Under **Line items**, press **Add line** or **Add from price list**. The discount, tax and total add up by themselves. Tick **Optional** for an extra, and untick **Count it in the total** to offer it without charging for it.
3. Under **Written to**, type another name, email or address only when it differs from the customer's own.
4. Write the text under **Content**, or start from **Templates**. **Insert field** has the table of items and totals; without it, the table goes below the text.
5. Press **Save proposal**, then **Send for signature**.

The person under **Assigned to** gets the notices about it. Untick **The customer can comment** to turn off comments.

## Follow proposals on a list or a board
Page: /admin/proposals
Needs: sales.view
Also: pipeline board drag status open revised declined accepted expired export filter proposals
The counters show how many proposals are in each status and what they add up to. Press **Show as a board** to see them in columns, and drag a card to another column or use **Move to** on the card. This changes the status only; nobody gets an email. A proposal the customer signed stays where it is. **Filters** narrows by status, person, dates and total, and the list has **Export** and **Columns** too.

## Turn a proposal into an estimate or invoice
Page: /admin/proposals
Needs: sales.manage
Also: convert proposal to invoice convert proposal to estimate accepted proposal bill
Open the proposal and choose **More > Convert to estimate** or **More > Convert to invoice**. The new draft has the same lines, discount and tax, and the proposal becomes accepted if it wasn't. Each proposal converts once. For a lead, make them a customer first.

## Save contract templates
Page: /admin/agreements/templates
Needs: sales.manage
Also: contract wording template proposal text
Open **Settings > Contract templates** and press **New template**, or press **Save as template** while writing a contract. Changing a template never changes contracts already written from it.

## Make a solar analysis and proposal
Page: /admin/solar
Needs: solar.manage
Also: solar panels roof savings proposal
1. Open **Sales > Solar** (or press **Solar analysis** on a lead).
2. Type the name, address and the yearly use or average monthly bill, and press **Run the analysis**.
3. On the result, press **Prepare a proposal**, then **Send by email** or copy the customer link.
4. **Make a contract** starts a contract from it (this also needs "Manage sales and finance").

## Change solar prices, equipment or the public calculator
Page: /admin/solar/settings
Needs: solar.manage
Also: solar settings price per watt panel utility
Open **Settings > Solar settings**. Change the numbers, equipment or utilities. Tick **Anyone with the link can get an estimate** under Public calculator to open the public page.

## Sell services in the online store
Page: /admin/store
Needs: sales.view
Also: online store product order shop price sale
An administrator turns the store on under **Settings > Add-ons and connections** (**Online store**). Then **Sales > Online store** shows the orders and products. With "Manage sales and finance", use **Add a product** and tick **For sale in the store**. Each order becomes an invoice the customer can pay online.
