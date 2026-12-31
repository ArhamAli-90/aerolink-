# AeroLink: QA Report

Date: 29 December 2026. Local server, Chromium browser.

## Automated

| File | Covers | Result |
| --- | --- | --- |
| `tests/booking-core.test.js` | Dates, time zones, fares, seats, trip status | 9 of 9 pass |
| `backend/test/rules-parity.test.js` | Browser and server prices agree on 50,000+ flights | Pass |
| `backend/test/api.test.js` | Sessions, roles, private data, price tampering, double booking, guessing, cross-site requests, file access, staff actions, public mode | 15 of 15 pass |

## Checked in the browser

| Area | Check | Result |
| --- | --- | --- |
| Website | Opens for guests, prices match search results | Pass |
| Website | Search, sign up, land on the same flight results | Pass |
| Website | Same city chosen twice is refused | Pass |
| Login | Wrong email and wrong password give the same message | Pass |
| Login | Admin, security and passenger open the right page from one form | Pass |
| Login | `/admin.html` and `/security.html` signed out go to login | Pass |
| Login | New admin login works in a browser holding old data; old one is refused | Pass |
| Login | Password set by admin works for the passenger | Pass |
| Booking | Two travellers, Flex, 21:50 flight: boarding 21:10, own gate | Pass |
| Booking | Trip, seat change and bag scan survive a refresh | Pass |
| Booking | Business seat cannot be chosen on Flex | Pass |
| Booking | Wallet with no balance is refused | Pass |
| Booking | Light fare: seat fee charged, no bag tag | Pass |
| Security | Scripts cannot read the login token; no accounts or trips in browser storage | Pass |
| Security | After sign out, Back shows no staff data and the last trip is gone from the page | Pass |
| Security | A session ended elsewhere returns to login with a message | Pass |
| Admin | Create, delete with confirmation, airline add, pause and delete; HTML in names is shown as text | Pass |
| Security desk | Clear, stop and re-check bags, find a passenger, report and solve a problem; 375, 768 and 1366 px, light and dark | Pass |
| Phone app look | Welcome, sign up, booking, trip, bag and account at 390 px in a browser, light and dark | Pass |
| Android project | Build and run in Android Studio | Not tested: no Android tools on the development computer |
| Trip plan | Two hours before, bag drop closed, boarding, in the air, landed and the next day | Pass |
| Time dial | Opens and closes, both themes, phone and desktop | Pass |
| Layout | 320, 375, 768, 1024, 1180, 1366 px: no sideways scroll, Sign out visible | Pass |

## Bugs fixed in this release

1. Bookings disappeared on refresh.
2. Every boarding pass showed 06:50 and gate D14.
3. Sign out was cut off at 1024 and 1366 px.
4. Flight and bag screens always showed Amsterdam to Lisbon.
5. Economy fares could take Business seats.
6. Calendar was fixed to September 2026; clocks said EDT in winter.
7. Android sync left out the manifest and icons.
8. The page signed people in as a sample passenger through Face ID, Apple and Google buttons. Those buttons are removed.
9. Sign up from the login screen lost the search in progress.

10. Accounts, password hashes and trips were kept in the browser. They are now on the server.
11. Admin rights were decided in the browser. The server now decides them.
12. The old Java file server sent every file in the folder, including private notes.
13. The last person's trip stayed in the page after sign out.
14. Bag details were copied into the Android app's search storage.
15. The time dial covered form fields and the phone search button.
16. Changing a password could make a short session last 30 days.
17. The bottom menu covered the flight panel on the 3D screen on tablets.
18. Six numbered tabs were shown twice and never said what to do. My trips is now a plan with one current step.
19. The bag screen showed planned times as if they had happened, and the demo button looked real.
20. The flight screen showed zero altitude and speed before departure. The live map now appears only in the air.
21. On Fly.io all visitors would have shared one login limit.
22. Of several password guesses sent at the same moment, one more than allowed could get through. Counting and refusing is now one step.
23. The password timing test measured once and failed on a busy computer. It now keeps the fastest of two.
24. The Android project held old unused login codes and databases. They are removed.

## Not tested

- The Android app on a phone or emulator (no Android tools on this computer).
- Safari and Firefox.
- Public mode behind a real HTTPS host.
- A professional penetration test.
- The live Vercel site; nothing has been deployed.
