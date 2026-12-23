# Sales, contracts and solar

## Create and send an estimate or invoice
Page: /admin/sales/new
Needs: sales.manage
Also: quote bill new invoice estimate send to customer publish email
1. Open **Sales > Estimates and invoices** and press **New document**.
2. Choose the customer, then the document type (estimate, invoice or credit note) and a title.
3. Add the lines. **Add from price list** adds saved items, and **Calculators** works out materials.
4. Set the taxes, discount, dates or payment schedule if you need them, and press **Save draft**.
5. Open the draft, check it, leave **Email it to the customer** ticked, and press **Publish to customer portal**.

After publishing, the amounts can't change. **Void document** cancels one that has no payments.

## Turn an estimate into an invoice
Page: /admin/sales
Needs: sales.manage
Also: convert estimate accepted
Open the published estimate and press **Convert to invoice**. The new invoice is a draft with the same lines. Check it, then publish it.

## Ask for a down payment or split an invoice into payments
Page: /admin/sales/new
Needs: sales.manage
Also: deposit instalment payment schedule progress payment due now
While writing the estimate or invoice, tick **Split into instalments** under **Payment schedule**. Give each part a label, a fixed amount or a percentage, and the days after the issue date it is due (0 means due the same day). The published invoice then shows what is due now.

## Record a payment
Page: /admin/sales
Needs: sales.manage
Also: paid check cash zelle bank transfer receive money partial
1. Open the invoice and press **Record payment**.
2. Type the amount and the date received, choose the method, and add a reference such as the check number.
3. Press **Save payment**.

To fix a mistake, remove the payment and record it again. Card payments a customer makes online are added by themselves.

## See who owes money
Page: /admin/sales
Needs: sales.view
Also: overdue unpaid awaiting payment outstanding balance
Open **Sales > Estimates and invoices** and choose the **Awaiting payment** or **Overdue** view. **Finance > Reports** shows the balances by how late they are and the customers who owe the most.

## Send an invoice again, share its link or download the PDF
Page: /admin/sales
Needs: sales.view
Also: resend email customer link print pdf download
Open the published document. **Email to customer** sends it again (this needs "Manage sales and finance"), **Customer link** opens the page the customer sees without signing in, and **Download PDF** saves a copy.

## Make an invoice repeat
Page: /admin/sales/new
Needs: sales.manage
Also: recurring monthly subscription repeat invoice
On the invoice form, set **How often** under **Repeat this invoice**, and an end date if there is one. After you publish it, a new draft is made on each date for you to review and publish. **Stop repeating** on the invoice ends it.

## Give a customer credit
Page: /admin/sales/new
Needs: sales.manage
Also: credit note refund reduce overpaid
1. Create a new document of the type credit note and publish it.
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
3. **PDF layout** sets the paper, text size, colour and footer. **Tax rates** and **Document numbers** are on the same page.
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
3. Open **Templates**, choose one and press **Replace the text**, or write under **Content**. The names and amounts from the details show in the text at once, marked, and change with them. **Insert field** adds another one.
4. The yellow note above the text lists what is still empty. Press a name there to go and fill it in.
5. Press **Save contract**, then **Send for signature**. Choose who gets it, add a message if you like and press **Send**.

The customer reads it, types their name and draws their signature, and their initials where the text asks for them. You get a notice. To make it ready without an email, choose **More > Mark as sent** and then **More > Copy link**.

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
Open **Sales > Proposals** and press **New proposal**. It works like a contract, with an **Open until** date in place of a start and end, and it can go to a lead as well as a customer. After that date nobody can accept it.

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
