# AeroLink: Architecture and Security

## 1. Overview

```
Browser (HTML, CSS, JavaScript)
   |  HTTPS, same address, JSON
Java 21 server (backend/src/aerolink)   website files + /api
   |  JDBC, parameters only
SQL database: H2 file (backend/data) or PostgreSQL
```

The server uses Java's built-in HTTP server and two database drivers, H2 and PostgreSQL. The browser shows data; the server decides everything.

## 2. Files

| File | Responsibility |
| --- | --- |
| `backend/src/schema.sql` | Tables, keys and limits |
| `Server.java` | Addresses, role checks, request checks, security headers |
| `Sessions.java`, `Passwords.java`, `RateLimiter.java` | Login tokens, password hashing, attempt limits |
| `AccountApi.java` | Login, signup, logout, change password |
| `TravellerApi.java` | Own trips, seats, wallet, preferences |
| `StaffApi.java` | Bags, incidents, accounts, airlines |
| `BookingRules.java` | Fares, flights and seats. Same rules as `booking-core.js`; a test compares both |
| `StaticFiles.java` | List of files the website may send |
| `api.js` | All calls from the browser to the server |
| `auth-portal.js`, `aerolink-app.js`, `public-site.js` | Screens |

## 3. Login token

1. After a correct password the server makes a random 256-bit token.
2. The browser keeps it in a cookie marked `HttpOnly` (scripts cannot read it), `SameSite=Strict` (other sites cannot use it) and, on HTTPS, `Secure`.
3. The database keeps only the token's SHA-256.
4. Passenger sessions last 12 hours, or 30 days with "Keep me signed in". Staff sessions last 8 hours and end after 30 minutes without use.
5. Logout, suspension and a new password end the session on the server.

`localStorage` holds only the theme and a "signed in" display hint. Older versions' accounts and trips are erased from it.

## 4. Protection

| Risk | Answer |
| --- | --- |
| Stolen database | PBKDF2-SHA256, 600,000 rounds, own salt per password; tokens hashed |
| Password guessing | Limits per person, address and account; same answer and timing for unknown emails |
| Reading other people's data | Role check on every address; every traveller query is limited to the signed-in account |
| Changed prices or points | The server calculates them; the browser's total must match |
| Same seat sold twice | Database key on flight, date and seat |
| SQL injection | Values are always parameters |
| Script injection | Output is escaped; the content policy blocks inline scripts |
| Requests from other sites | Strict cookie, required header, matching origin and known host name |
| Files leaking | Only listed files are sent; staff pages need the right session |
| Weak setup in public | Public mode refuses to start without a strong admin password and creates no demo accounts |

## 5. Decisions

| Decision | Reason |
| --- | --- |
| H2 on your own PC, PostgreSQL online | H2 needs no installation. Free hosts lose files at restart, so online data lives in PostgreSQL. The same SQL runs on both |
| No web framework | Few addresses, one library to keep updated |
| Fares come from a formula on route and date | The same search always shows the same price |

## 6. Before going public

- Choose a host that runs Java, with HTTPS and a disk that survives restarts.
- Set the variables listed in `README.md`.
- Back up `backend/data` regularly.
