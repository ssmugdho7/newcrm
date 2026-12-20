# Online store

Rebuilds the legacy **Online Customer Shopping** module (`products`): a list of services with prices that customers order online. It is the **Online store** add-on, off until an administrator installs it under Add-ons.

## For customers

- `/store` shows every service for sale, by category, with picture, description and price (a sale price shows with the regular price struck through until the sale ends). Anyone can look. The old `/products/client` addresses redirect there.
- Signed-in contacts with the **invoices** portal right get **Order services** in the portal menu (`/portal/store`, in English or Spanish). They pick a choice where a service has them, choose quantities (1 to 99, up to 30 lines), add a note and place the order. Each line on the invoice names the choice, such as "Garage door (Door size: 2 car garage)".
- **Side effect:** the order becomes a published invoice on their account, dated and due today, titled "Online order", with one line per service at the price shown. The customer lands on that invoice and can pay by card when Square is set up. Staff with **Manage sales** and administrators get an in-app notice, and the Telegram chats get the usual invoice alert when that alert is on. No email is sent.
- Contacts without the invoices right get 403 from the API and don't see the menu entry.

## For staff

**Online store** (`/admin/store`, from the add-on link) needs **View sales** to look and **Manage sales** to change products. It lists the latest 50 orders with their invoices, and every product, including those not for sale. A product has a name, category, description, price, optional "per" unit, optional sale price and end date, choices that set the price (one per line, such as `Door size: 2 car garage = 2900`; the customer picks one per line of the order and its price replaces the regular price), picture (JPEG, PNG or WebP up to 5 MB, stored privately and served through `/store-image/…`) and a "for sale" switch. Deleting asks for DELETE; past orders and invoices keep their lines.

## Not rebuilt

Gift cards, coupons, referrals, reviews, wish lists, abandoned-cart emails, upsells and the exit pop-ups. None had data in the old CRM except what the import report counts.

## Import

`crm:import-legacy --only=store` copies `tblproduct_master` (name, category from `tblproduct_categories`, description as plain text, price, sale price and end date, picture), its variations as choices (`tblproduct_variations` with `tblvariations` and `tblvariation_values`; "No Selection" values are the regular price and are left out) and `tblorder_master` with `tblorder_items` (linked to the imported customer and invoice). Pictures are read from the module's own folder: copy the old server's `modules/products/uploads/` into the uploads copy as `products/`; a missing picture is listed in the report. When the old store was on (`product_menu_disabled` not 1) and had products, the add-on is installed, once.
