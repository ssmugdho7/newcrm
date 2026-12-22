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

## Write a contract or proposal and get it signed
Page: /admin/agreements/new
Needs: sales.manage
Also: agreement signature e-sign sign online send for signature contract make create draft
1. Open **Sales > Contracts** and press **New contract** or **New proposal**.
2. Choose the customer (a proposal can also go to a lead).
3. Type the title, value and dates. **Templates** adds ready wording, and **Insert field** adds details such as the customer's name.
4. Save the draft, open it, leave **Email it for signature** ticked and press **Send for signature**.

The customer reads it, types their name and draws their signature. You get a notice. **Signing link** opens the page they see.

## Change a contract after it was sent or signed
Page: /admin/agreements
Needs: sales.manage
Also: edit signed contract void clear signature amend
Only drafts can be edited. For a sent one, press **Void** and write a new one. For an accepted one, an administrator can choose **Clear signature**, which takes it back to draft so it can be changed and sent again.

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
