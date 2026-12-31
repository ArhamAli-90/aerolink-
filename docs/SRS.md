# AeroLink: Software Requirements

Version 3.0, 29 December 2026

## 1. Purpose

AeroLink is a flight booking website with a passenger area and two staff consoles. It is a demonstration: payments are simulated and no airline ticket is issued.

## 2. Users

| User | What they can do |
| --- | --- |
| Visitor | Browse the website, compare fares, sign up, log in |
| Passenger | Book, choose and change seats, see boarding pass, gate, flight status and bags |
| Security officer | Screen bags, handle alerts |
| Administrator | Manage accounts, passwords and airlines, read the audit log |

## 3. Functional requirements

| ID | Requirement | Status |
| --- | --- | --- |
| WEB-1 | The main link opens the public website, not a login wall | Done |
| WEB-2 | The header shows Log in and Sign up on every screen size | Done |
| WEB-3 | Any booking or trip button opens login or signup when signed out | Done |
| WEB-4 | After login or signup the visitor continues the search they started | Done |
| WEB-5 | The browser Back button moves between website and login | Done |
| AUTH-1 | One login form for every role; the account decides what opens | Done |
| AUTH-2 | `/admin` and `/security` send signed-out visitors to that login form | Done |
| AUTH-3 | No accounts or passwords are shown on the login screen | Done |
| AUTH-4 | The same message is shown for a wrong email and a wrong password | Done |
| AUTH-5 | Five wrong passwords pause that person for 5 minutes; wider limits apply per address and per account | Done |
| AUTH-6 | An administrator can set a new password for another account | Done |
| AUTH-7 | People can change their own password; other devices are signed out | Done |
| AUTH-8 | Password reset by email | Needs an email service |
| BOOK-1 | Dates run from tomorrow to 11 months ahead | Done |
| BOOK-2 | Flight length and arrival time depend on the route and time zone | Done |
| BOOK-3 | Business seats need a Business fare | Done |
| BOOK-4 | A trip survives refresh and belongs to one account | Done |
| BOOK-5 | Gate, boarding time, flight status and bag screens show the booked flight | Done |
| BOOK-6 | Wallet payment needs enough balance and reduces it | Done |
| BOOK-7 | The server works out every price, and one seat is sold once | Done |
| BOOK-8 | Real payment and ticketing | Out of scope |
| ADM-1 | A suspended airline disappears from search | Done |
| TRIP-1 | My trips shows one thing to do now, with the time and the reason, then every step of the trip | Done |
| TRIP-2 | Seat, bag, gate, boarding pass and flight share one bar that names the trip | Done |
| TRIP-3 | The bag screen says where the bag is and what to do; planned times are marked "about" and the demo button is explained | Done |
| STAFF-1 | Admin and Security desk start with what needs attention, then lists with plain states and one main button per row | Done |
| STAFF-2 | Blocking or deleting a person asks first and says what will happen | Done |
| APP-1 | The phone app has its own look (`app-mobile.css`), separate from the website; `?app=1` previews it in a browser | Done |
| APP-2 | The app opens the hosted server over HTTPS and shows a "Try again" page without a connection | Written, not run on a phone |
| SEC-1 | A person can read and change only their own trips, bags, wallet and profile | Done |
| SEC-2 | Staff data and staff pages are sent only to the right role | Done |
| SEC-3 | Logins, bookings and staff actions are recorded; nobody can edit the record | Done |

## 4. Quality requirements

- Works from 320px to desktop width without sideways scrolling, in light and dark themes.
- Keyboard focus is visible; form errors are written in plain words.
- Passwords are stored only as salted hashes. The login token cannot be read by page scripts.
- The database is free and needs no separate installation.

## 5. Known limits

- The live Vercel site has no backend yet. The Java server needs its own host with HTTPS.
- There is no email service, so no email confirmation or reset links.
- There is no two-step login.
- Fares, gates and flight status are generated, not live.
- The Android app needs the server address in `strings.xml` before login works there.
