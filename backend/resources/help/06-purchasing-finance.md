# Purchasing and finance

## Add a subcontractor or supplier
Page: /admin/vendors/new
Needs: purchasing.manage
Also: vendor new subcontractor insurance w-9 licence certificate
1. Open **Purchasing > Vendors** and press **Add vendor**.
2. Choose the type, and fill in the company, trade, contact, licence and insurance date. Save.
3. On the vendor's page, add the insurance certificate or W-9 under **Documents**.

The list warns when insurance is missing or about to expire. Subcontractors can also apply at /forms/subcontractor-application. Open **Review applications** on the Vendors page to approve or reject them.

## Give a vendor their own portal link
Page: /admin/vendors
Needs: purchasing.manage
Also: vendor portal subcontractor access link
Open the vendor, find **Vendor portal** and press **Create link**, then email or copy it. The vendor sees their orders, subcontracts and bills, and can send documents, without an account. **Turn off** stops the link.

## Create a purchase order
Page: /admin/purchase-orders/new
Needs: purchasing.manage
Also: order materials po buy receive delivery
1. Open **Purchasing > Purchase orders** and press **New order**.
2. Choose the vendor and project, add the lines (**Add saved item** uses your purchasing items) and save the draft.
3. On the order, use **Vendor copy > Send by email**, or press **Mark as ordered** when you place it yourself.
4. When it arrives, press **Mark as received**. **Record as expense** adds the cost to the job once.

## Keep a list of materials you buy
Page: /admin/purchasing-items
Needs: purchasing.view
Also: purchasing items materials usual cost
Open **Purchasing > Purchasing items**. With "Manage purchasing" you can use **Add an item** and set its usual cost. These items can be picked on purchase orders. Items you sell are in the **Price list** instead.

## Compare vendor quotes
Page: /admin/vendor-quotes
Needs: purchasing.manage
Also: quote from subcontractor accept price
Open **Purchasing > Vendor quotes** and press **Add quote**. On a quote, press **Accept quote** or **Decline**. **Turn into an order** makes a draft purchase order from an accepted one.

## Enter and pay a vendor bill
Page: /admin/vendor-bills/new
Needs: purchasing.manage
Also: bill payable owe subcontractor pay
1. Open **Purchasing > Vendor bills** and press **Add bill**. Choosing a purchase order fills in most of it.
2. Save it. When you pay, open the bill and use **Record a payment**.
3. **Record as expense** adds the cost to the project once. Don't also record its order.

The top of the list shows what is still owed and what is overdue. The CRM records the payment but does not send money.

## Write a subcontract and get it signed
Page: /admin/vendor-contracts/new
Needs: purchasing.manage
Also: subcontractor agreement countersign vendor contract
1. Open **Purchasing > Subcontracts** and press **New subcontract**.
2. Choose the subcontractor, a template if there is one, the value and dates, and save.
3. Press **Send for signature**. The subcontractor signs on a private link.
4. Press **Countersign** to sign for the company.

**Settings > Subcontract templates** keeps the wording.

## Add wording for subcontracts
Page: /admin/vendor-contracts/templates
Needs: purchasing.manage
Also: subcontract template
Open **Settings > Subcontract templates** and use **Add a template**. Fields such as {vendor_name} and {contract_value} are filled in when a contract is written from it.

## Record an expense
Page: /admin/expenses/new
Needs: sales.manage
Also: cost receipt spending job cost billable tax repeat rent subscription monthly
1. Open **Finance > Expenses** and press **New expense**.
2. Add the receipt, type what it was for, the amount, category, date and vendor. Link the project so job profit stays right, and tick **Billable to the customer** if they pay for it.
3. If a company card paid it, choose the card under **Paid with**.
4. For a cost that comes back, such as rent, fill in **Repeat (optional)**. A copy is added by itself each time.

## Find your way around the Expenses page
Page: /admin/expenses
Needs: sales.view
Also: search find expense totals year billable not invoiced billed charge customer convert invoice export excel bulk change import spreadsheet csv copy
The cards on top add up the year: everything, billable, non billable, not invoiced and billed. Press one to see those expenses. **Totals for** switches the year.
- Open an expense and press **Convert to invoice** to charge the customer for it. That starts a draft invoice.
- **Filters** finds expenses by category, payment method, card, date or amount. **Columns** and **Export** work as on the other lists.
- Tick several expenses and press **Change selected** to change their category, payment method or card at once.
- **Import** adds many from a spreadsheet saved as CSV. Press **Check file** first: it shows what is wrong without saving anything.

## Change the expense categories
Page: /admin/expense-categories
Needs: admin
Also: rename category add cost type order materials labor
Open **Settings > Expense categories**. Change a name and press **Save**, or add a new one at the end. The arrows set the order in which they are offered. A category that expenses use can be renamed but not removed. The **+** beside the category on the expense form adds one or changes a name too.

## See income, spending and who owes money
Page: /admin/reports
Needs: sales.view
Also: report profit cash flow year collected
Open **Finance > Reports** and choose the year. It shows invoiced, collected, expenses and net cash, unpaid balances and spending by category. For profit and loss or a balance sheet, use **Finance > Accounting > Reports**.

## Use the accounting books
Page: /admin/accounting
Needs: accounting.view
Also: accounting bookkeeping chart of accounts journal ledger balance sheet profit and loss trial balance
**Finance > Accounting** has tabs for the chart of accounts, bank feeds, journal, checks, reconcile, budgets, reports and settings. Published invoices, payments and expenses post by themselves. To change one of those entries, change the invoice, payment or expense. With "Keep the accounting books" you can press **Add account**, **Journal entry** or **Transfer**.

## See what was spent on the company credit card
Page: /admin/accounting/reports
Needs: accounting.view
Also: credit card report company card charges expenses vendor owed statement
1. Add each card once: **Finance > Accounting**, **Add account**, type **Credit card**.
2. On each expense, choose the card under **Paid with**. Charges that come in through **Bank feeds** count too.
3. Open **Finance > Accounting > Reports** and press **Credit cards**. It shows what was owed, each charge, the payments and what is owed now, by category and vendor. **Export** gives a file for Excel.

The same page has expenses by vendor, money in and out, profit and loss by month, who owes us, whom we owe, sales by customer and sales tax.

## Bring in bank and card transactions
Page: /admin/accounting/bank
Needs: accounting.manage
Also: bank feed statement csv upload plaid connect bank credit card transactions match
1. Open **Finance > Accounting > Bank feeds** and press **Upload a statement**. Choose the account and the CSV file from your bank's website.
2. Go through the list. **Confirm** accepts a match with something already in the books. **Add** posts it to the account you choose. **More** matches it by hand, splits it, or leaves it out.
3. **Undo** takes back a choice.

An administrator can press **Connect a bank** instead, so new transactions arrive by themselves. That needs the Plaid keys under **Settings > Add-ons and connections**.

## Write and print a check
Page: /admin/accounting/checks/new
Needs: accounting.manage
Also: check print void bank
1. Open **Finance > Accounting > Checks** and press **Write check**.
2. Choose the bank account, who it pays, and the accounts it goes to. The number is given automatically if you leave it blank.
3. Save, then press **Print check**. **Void check** takes it out of the books and keeps its number.

## Match the books to the bank statement
Page: /admin/accounting/reconcile
Needs: accounting.manage
Also: reconcile bank statement
1. Open **Finance > Accounting > Reconcile**, choose the account, and type the statement's end date and ending balance. Press **Start reconciling**.
2. Tick each line that is on the statement.
3. When the difference is zero, press **Finish**. **Save for later** keeps your ticks.

## Plan a budget
Page: /admin/accounting/budgets
Needs: accounting.manage
Also: budget plan income spending actual
Open **Finance > Accounting > Budgets**, use **New budget**, and start from last year or from empty. **Edit amounts** fills in each month, and **Spread evenly** shares a yearly figure. The budget page compares the plan with the actual figures.

## Send the books to the accountant or QuickBooks
Page: /admin/accounting/reports
Needs: accounting.view
Also: quickbooks export iif csv accountant tax
Open **Finance > Accounting > Reports**, choose the dates, and use **Export for QuickBooks** at the bottom.

## Choose how invoices and expenses post to the books
Page: /admin/accounting/settings
Needs: accounting.manage
Also: accounting settings posting basis accrual cash financial year
Open **Settings > Accounting settings**. Choose the basis, the first month of the financial year and the account for each kind of posting. **Post everything again** applies the changes to past records too, so past reports change.
