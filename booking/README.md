# Tempah: orders and bookings

One web app for three kinds of business:

| Tab | For | Customer picks | Blocks |
|---|---|---|---|
| 🍜 Food | stall / cafe | menu items + qty, pickup time or ASAP | nothing (untick an item when sold out) |
| ✂️ Services | barber, salon, car wash… | service, date, time slot | that time slot (by service duration) |
| 🏠 Rooms | homestay / room | room, check-in, check-out | those nights for that room |

A tab only shows if you have items of that type, so a food stall only sees Food.

Same stack as Nest: `index.html` + `core.js`, vanilla JS, no build step, Google Sheet as the database via Apps Script, free on GitHub Pages.

## How it works
1. Customer opens the page, orders/books, enters name + phone.
2. They get an order number and a **Send on WhatsApp** button with the details pre-filled to you.
3. You open `…/booking/#owner`, enter your PIN, see **new / confirmed / today / all**, tap **Confirm → Done** or **Cancel** (cancel frees the slot/dates). **WhatsApp** replies to the customer with a ready confirmation message.
4. Payment happens outside the app (cash / DuitNow on pickup or arrival).

The server re-checks every order (prices, open slots, room dates) inside a lock, so two customers can't take the same slot and nobody can change a price from their browser. The public page sees booked times and dates only, never names or phones.

## Try it
Open `booking/index.html`. With `API_URL` empty it runs in **demo mode**: sample menu, services and rooms, data stays in your browser, owner PIN `1234`.

## Go live
1. New Google Sheet **Tempah DB** → Extensions → Apps Script.
2. Paste `Code.gs`. Add a second script file named `core` and paste `core.js` into it.
3. Project Settings → time zone **Kuala Lumpur**. Script properties → add `PIN` = your owner PIN (use 6+ digits).
4. Deploy → New deployment → **Web app**, execute as **Me**, access **Anyone**. Copy the `/exec` URL.
5. Put it in `API_URL` at the top of `index.html`, commit, and GitHub Pages serves it at `https://<user>.github.io/Home-Nest/booking/`.
6. Open `#owner` → **Settings**: business name, WhatsApp number (`60123456789`), opening hours, slot length, how many customers at once. **Items**: add your menu / services / rooms.
7. Share the customer link (Instagram bio, WhatsApp status, a QR code on the counter).

After changing `Code.gs` or `core.js`: Deploy → Manage deployments → Edit → *New version* (keeps the URL). Keep `core.js` in the repo and in Apps Script the same.

Sheet tabs (made automatically): `items`, `orders`, `settings`. You can read and edit them directly.

## Check the rules
`node booking/core.test.js` → `core ok`.

## Not in this draft
Online payment, closed days / holidays, per-staff schedules, email or push alerts to the owner, customer accounts, multiple shops in one Sheet.
