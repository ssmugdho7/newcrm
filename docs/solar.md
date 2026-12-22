# Solar

Solar analyses, proposals and contracts, replacing the old CRM's Solar Pro add-on (version 1.1.4), which held 6 analyses, 2 proposals, 5 contracts and 3 contract templates.

## Who can use it

- Staff with the **Solar** grant (`solar.manage`) and administrators, at **Solar** (`/admin/solar`). Staff without the grant get a 403 from the API and are sent back to the overview.
- **Solar settings** (`/admin/solar/settings`) need the same grant: the calculator's numbers, equipment and utilities.
- Making a contract from an analysis also needs the Sales grant (`sales.manage`), because it creates a contract in Contracts.
- Customers and visitors use three public pages, none of which need a sign-in:
  - `/forms/solar`: the calculator. Off until it's turned on in Solar settings (the page then says it isn't available, and the API answers 404).
  - `/solar/report/{token}`: an analysis report.
  - `/solar/proposal/{token}`: a proposal, with accept or decline and questions.
  Each page is in English, or in Spanish with `?lang=es`, and has a language switch. The tokens are 48 random hex characters. Old Solar Pro links (`/solar_pro/estimate`, `/solar_pro/portal/{token}`, `/solar_pro/proposal/{token}`) redirect to the new pages, and imported analyses and proposals keep their tokens.

## An analysis

Staff type a name and address, the yearly use in kWh or the average monthly bill, and optionally the utility, panel and inverter. **Solar analysis** on a lead opens the form filled in from the lead and links the analysis to it.

- **Google roof data**: with a Google key added under **Add-ons → Google roof data for Solar**, or `GOOGLE_SOLAR_API_KEY` in the server `.env` (`GOOGLE_GEOCODING_API_KEY` too if geocoding uses a separate key), the address is geocoded and Google's Solar API (`buildingInsights:findClosest`, at the imagery quality chosen in settings) gives the roof's panel layouts. The layout closest to the target share of the yearly use is picked. Without a key, or when Google has no roof data, the **quick estimate** is used instead: a set kWh per panel per day. The page says which one was used.
- The calculation is the old add-on's, unchanged: system size, yearly production after losses, price per panel or per watt, month-by-month bills with and without solar (a monthly customer charge plus an energy rate, Florida's monthly share of use and production, extra production not credited), first-year savings, payback and savings over the set years with utility price increases and panel wear, a loan payment, the 30% federal tax credit and the environmental figures. A test checks it against an old analysis.
- **Make a lead** creates a lead with the source "Solar Portal", alerts lead managers and Telegram, and links it.
- **Prepare a proposal** makes a proposal that is open for 30 days. Staff can copy its link or **Send by email** (20 a minute). The customer reads the numbers, asks questions (20 a day per proposal; answers and questions are limited to 10 a minute) and accepts with their name and email, or declines. The name, email, phone, IP address and browser are kept with an acceptance. Staff with the grant and the proposal's maker get a notification for each answer and question.
- **Make a contract** fills a contract template with the solar merge fields (`{system_kw}`, `{system_price}`, `{panel_count}`, `{loan_payment}` and the rest, the old add-on's names, listed in the template editor as "Solar: …") and opens the new draft contract, which is sent and signed like any other contract. Initials boxes from old Solar Pro templates became `{customer_initials}`.
- Delete removes the analysis and its proposals for good. Leads and contracts made from it stay.

## The public calculator

When it is on, a visitor gives their name, email, a 10-digit phone, address and bill, and lands on their report. A hidden field catches bots. It allows 3 estimates a minute and 15 an hour from one address, and 60 an hour in all.

- If the email belongs to a customer contact, the analysis is linked to that customer. If it belongs to a lead, it is linked to that lead with a note. Otherwise a new lead is made, if **Make a lead from each new estimate** is ticked. Nothing on the page says whether the email was already known.
- Staff with the grant get a notification.

## Settings

The numbers (with the old add-on's values imported) are grouped as sizing, price, utility bill, savings over the years, loan and environment. Each has a range the API enforces, and watt pricing needs a price per watt. Equipment (panels, inverters, batteries) has a maker, model, watts, warranty, cost and sale price. Utilities have a name, short name, service area and website. Deleting either asks for DELETE, and analyses that used them keep their numbers.

## API

Staff (grant `solar.manage`): `GET/POST /api/v1/solar/analyses`, `GET/DELETE /api/v1/solar/analyses/{id}`, `POST /api/v1/solar/analyses/{id}/lead`, `…/proposals`, `…/contracts`, `POST /api/v1/solar/proposals/{id}/send`, `…/comments`, `GET/PUT /api/v1/solar/settings`, and `POST/PUT/DELETE` for `/api/v1/solar/equipment` and `/api/v1/solar/utilities`.

Public: `GET /api/v1/public/solar/calculator`, `POST /api/v1/public/solar/estimate`, `GET /api/v1/public/solar/reports/{token}`, `GET /api/v1/public/solar/proposals/{token}`, `POST …/answer`, `POST …/comments`.

## Not built

- Roof image layers (Google's flux and shade maps) and file uploads in the calculator. Neither was used in the old CRM.
- The old templates' own styling classes; their text comes across.

## Import

`php artisan crm:import-legacy --only=solar` brings the settings (only while Solar settings haven't been saved by hand), equipment, utilities, analyses with their months, proposals with comments and acceptance, templates as "Solar: …" contract templates and the contracts. Signed contracts keep their signature and the initials images. The Google keys are stored encrypted in the old CRM and aren't copied: set `GOOGLE_SOLAR_API_KEY` in the server `.env`. The old calculator was on; the import turns it on too and warns about it.
