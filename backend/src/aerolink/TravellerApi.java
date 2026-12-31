package aerolink;

import aerolink.BookingRules.Airport;
import aerolink.BookingRules.Flight;
import aerolink.BookingRules.Tier;
import aerolink.Database.Tx;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** A person's own trips, wallet, bags and preferences. Every query is limited to the signed-in account. */
final class TravellerApi {
    private static final int REDEEM_POINTS = 5000;
    private static final int REDEEM_EUROS = 25;
    private static final int SCAN_STEPS = 5;
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final Database db;

    TravellerApi(Database db) {
        this.db = db;
    }

    Object state(Request req) {
        return db.tx(tx -> state(tx, req.accountId()));
    }

    private static Map<String, Object> state(Tx tx, String accountId) throws SQLException {
        Map<String, Object> account = tx.first("SELECT * FROM accounts WHERE id = ?", accountId);
        List<Map<String, Object>> trips = tx.query("""
                SELECT t.*, a.image_src FROM trips t LEFT JOIN airlines a ON a.id = t.airline_id
                WHERE t.account_id = ? ORDER BY t.booked_at""", accountId);
        Map<Object, List<Map<String, Object>>> seats = new LinkedHashMap<>();
        for (Map<String, Object> seat : tx.query("""
                SELECT s.* FROM trip_seats s JOIN trips t ON t.id = s.trip_id WHERE t.account_id = ? ORDER BY s.position""", accountId)) {
            seats.computeIfAbsent(seat.get("tripId"), k -> new ArrayList<>()).add(seat);
        }
        for (Map<String, Object> trip : trips) {
            List<Map<String, Object>> own = seats.getOrDefault(trip.get("id"), List.of());
            trip.put("date", trip.remove("flightDate"));
            trip.put("seats", own.stream().map(s -> s.get("seat")).toList());
            trip.put("seatPaid", own.stream().map(s -> s.get("paid")).toList());
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("account", AccountApi.view(account));
        out.put("trips", trips);
        out.put("activeTripId", account.get("activeTripId"));
        out.put("walletBalance", account.get("walletBalance"));
        out.put("seatPref", account.get("seatPref"));
        out.put("mealPref", account.get("mealPref"));
        out.put("bags", tx.query("SELECT * FROM bags WHERE owner_id = ? ORDER BY updated_at DESC", accountId));
        return out;
    }

    /** Seats already sold on a flight. Says which seats, never who has them. */
    Object soldSeats(Request req) {
        String flightNo = req.text("flightNo", "Flight", 12);
        String date = date(req).toString();
        return Map.of("seats", db.tx(tx -> sold(tx, flightNo, date)));
    }

    private static Set<String> sold(Tx tx, String flightNo, String date) throws SQLException {
        Set<String> seats = new HashSet<>(BookingRules.SOLD_SEATS);
        for (Map<String, Object> row : tx.query("SELECT seat FROM trip_seats WHERE flight_no = ? AND flight_date = ?", flightNo, date)) seats.add((String) row.get("seat"));
        return seats;
    }

    private static LocalDate date(Request req) {
        try {
            return LocalDate.parse(req.text("date", "Date", 10));
        } catch (DateTimeParseException e) {
            throw new ApiException(400, "Choose a departure date.");
        }
    }

    /** The browser says what it wants; flight, fare, fees and total are worked out here. */
    Object book(Request req) {
        Airport from = BookingRules.airport(req.text("from", "Departure city", 3));
        Airport to = BookingRules.airport(req.text("to", "Destination", 3));
        if (from == to) throw new ApiException(400, "Choose two different cities.");
        LocalDate date = date(req);
        // One day of slack each way, because the traveller's "today" can differ from UTC.
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        if (date.isBefore(today) || date.isAfter(today.plusDays(332))) throw new ApiException(400, "Choose a date from tomorrow up to 11 months ahead.");
        Tier tier = BookingRules.TIERS.get(req.oneOf("fareKey", "light", "flex", "comfort", "business"));
        String flightId = req.text("flightId", "Flight", 20);
        String meal = req.oneOf("meal", "Standard", "Vegetarian", "Halal", "Gluten-free");
        boolean wallet = req.oneOf("pay", "card", "wallet").equals("wallet");
        int expectedTotal = req.integer("total", 0, 10_000_000);
        List<String> seats = req.list("seats").stream().map(BookingRules::checkSeat).toList();
        if (seats.isEmpty() || seats.size() > 6 || new HashSet<>(seats).size() != seats.size()) throw new ApiException(400, "Choose one seat for each traveller.");
        for (String seat : seats) {
            if (!BookingRules.seatAllowed(seat, tier.key())) throw new ApiException(400, "Seat " + seat + " is not included in your fare.");
        }

        return db.tx(tx -> {
            // The row lock makes two bookings at the same moment pay one after the other.
            Map<String, Object> account = tx.first("SELECT * FROM accounts WHERE id = ? FOR UPDATE", req.accountId());
            Flight flight = BookingRules.flights(from, to, date, tx.query("SELECT * FROM airlines ORDER BY sort_order")).stream()
                    .filter(f -> f.id().equals(flightId)).findFirst()
                    .orElseThrow(() -> new ApiException(409, "This flight is no longer on sale. Choose another."));
            if (flight.depAt() <= System.currentTimeMillis()) throw new ApiException(409, "This flight has already departed. Choose another.");
            int total = BookingRules.total(flight, tier, seats, (String) account.get("tier"));
            if (total != expectedTotal) throw new ApiException(409, "The price changed to €" + total + ". Refresh the page and check your booking.");
            int balance = (Integer) account.get("walletBalance");
            if (wallet && balance < total) throw new ApiException(409, "Your wallet has €" + balance + ". Choose the demo card instead.");

            String code = randomCode();
            String tripId = "TRIP-" + Passwords.newToken().substring(0, 20);
            String bagTag = tier.bags() == 0 ? "" : "%04d %04d".formatted(Passwords.RANDOM.nextInt(10_000), Passwords.RANDOM.nextInt(10_000));
            int belt = BookingRules.belt(flight.flightNo(), to);
            long now = System.currentTimeMillis();
            tx.update("""
                    INSERT INTO trips (id, account_id, pnr, from_code, from_city, to_code, to_city, flight_no, airline, aircraft, airline_id, flight_date,
                      dep_at, arr_at, dep_time, arr_time, arr_day, boarding_time, gate, belt, zone, travellers, fare_key, fare, bag_text, bag_tag, meal, paid, booked_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    tripId, req.accountId(), "AX-" + code, from.code(), from.city(), to.code(), to.city(), flight.flightNo(), flight.airline(), flight.aircraft(),
                    flight.airlineId(), date.toString(), flight.depAt(), flight.arrAt(), flight.dep(), flight.arr(), flight.arrDay(),
                    BookingRules.localTime(flight.depAt() - 40 * 60_000L, from.zone()), BookingRules.gate(from, flight.flightNo(), date), belt,
                    tier.key().equals("business") ? "1" : "2", seats.size(), tier.key(), tier.name(), tier.bagText(), bagTag, meal, total, now);
            for (int i = 0; i < seats.size(); i++) {
                takeSeat(tx, flight.flightNo(), date.toString(), seats.get(i), tripId, i, BookingRules.seatPrice(seats.get(i), tier.key()));
            }
            if (!bagTag.isEmpty()) {
                tx.update("""
                        INSERT INTO bags (bag_id, owner_id, owner_name, flight, route, checkpoint, hold, belt, weight_kg, status, security_state, updated_by, updated_at, note)
                        VALUES (?, ?, ?, ?, ?, ?, 'Not loaded', ?, ?, 'SCREENING', 'PENDING', ?, ?, ?)""",
                        bagTag, req.accountId(), account.get("fullName"), flight.flightNo(), from.code() + " ➔ " + to.code(), from.code() + " bag drop",
                        "Belt " + belt + " · " + to.code() + " Arrivals", tier.key().equals("business") ? 32 : 23, req.accountId(), now,
                        "Tag issued for " + date + " · bag not dropped off yet");
            }
            int points = (Integer) account.get("points") + tier.points() * seats.size();
            boolean passenger = "user".equals(account.get("role"));
            String level = passenger ? BookingRules.tierFor(points, (String) account.get("tier")) : (String) account.get("tier");
            tx.update("UPDATE accounts SET points = ?, tier = ?, wallet_balance = ?, active_trip_id = ?, assigned_flight = ? WHERE id = ?",
                    points, level, wallet ? balance - total : balance, tripId, flight.flightNo() + " · " + from.code() + " ➔ " + to.code(), req.accountId());
            Audit.add(tx, req, "TRIP_BOOKED", "AX-" + code + " " + flight.flightNo() + " " + date);
            return state(tx, req.accountId());
        });
    }

    private static String randomCode() {
        StringBuilder code = new StringBuilder();
        for (int i = 0; i < 6; i++) code.append(CODE_ALPHABET.charAt(Passwords.RANDOM.nextInt(CODE_ALPHABET.length())));
        return code.toString();
    }

    /** The table's primary key allows one owner per seat, even when two people book at once. */
    private static void takeSeat(Tx tx, String flightNo, String date, String seat, String tripId, int position, int paid) throws SQLException {
        ApiException taken = new ApiException(409, "Seat " + seat + " was just taken. Choose another.");
        if (BookingRules.SOLD_SEATS.contains(seat)) throw taken;
        try {
            tx.update("INSERT INTO trip_seats (flight_no, flight_date, seat, trip_id, position, paid) VALUES (?, ?, ?, ?, ?, ?)", flightNo, date, seat, tripId, position, paid);
        } catch (SQLException e) {
            if (Database.isDuplicate(e)) throw taken;
            throw e;
        }
    }

    /** Someone else's trip answers exactly like one that does not exist. */
    private static Map<String, Object> ownTrip(Tx tx, Request req, String id) throws SQLException {
        Map<String, Object> trip = tx.first("SELECT * FROM trips WHERE id = ? AND account_id = ? FOR UPDATE", id, req.accountId());
        if (trip == null) throw new ApiException(404, "Trip not found.");
        return trip;
    }

    /** Swaps the first seat of the trip for a new one. */
    Object changeSeat(Request req, String tripId) {
        String seat = BookingRules.checkSeat(req.text("seat", "Seat", 3));
        return db.tx(tx -> {
            Map<String, Object> trip = ownTrip(tx, req, tripId);
            if ((Long) trip.get("depAt") <= System.currentTimeMillis()) throw new ApiException(409, "This flight has departed, so the seat cannot be changed.");
            String fareKey = (String) trip.get("fareKey");
            if (!BookingRules.seatAllowed(seat, fareKey)) {
                throw new ApiException(400, BookingRules.isBusinessSeat(seat) ? "Business seats need a Business fare." : "Your Business fare covers rows 1 and 2.");
            }
            List<Map<String, Object>> seats = tx.query("SELECT * FROM trip_seats WHERE trip_id = ? ORDER BY position", tripId);
            if (seats.stream().anyMatch(s -> seat.equals(s.get("seat")))) throw new ApiException(409, "That is already your seat.");
            Map<String, Object> old = seats.get(0);
            int paid = (Integer) old.get("paid");
            if (BookingRules.seatPrice(seat, fareKey) > paid) throw new ApiException(400, "Light fares can only move to a seat of the same price or lower.");
            tx.update("DELETE FROM trip_seats WHERE trip_id = ? AND seat = ?", tripId, old.get("seat"));
            int last = (Integer) seats.get(seats.size() - 1).get("position");
            takeSeat(tx, (String) trip.get("flightNo"), (String) trip.get("flightDate"), seat, tripId, last + 1, paid);
            return state(tx, req.accountId());
        });
    }

    Object openTrip(Request req, String tripId) {
        return db.tx(tx -> {
            ownTrip(tx, req, tripId);
            tx.update("UPDATE accounts SET active_trip_id = ? WHERE id = ?", tripId, req.accountId());
            return state(tx, req.accountId());
        });
    }

    /** Demo button on the bag screen: moves the traveller's own bag to its next step. */
    Object nextScan(Request req, String tripId) {
        return db.tx(tx -> {
            Map<String, Object> trip = ownTrip(tx, req, tripId);
            if ("".equals(trip.get("bagTag"))) throw new ApiException(409, "This trip has no checked bag.");
            tx.update("UPDATE trips SET scan_step = MOD(scan_step + 1, ?) WHERE id = ?", SCAN_STEPS, tripId);
            return state(tx, req.accountId());
        });
    }

    Object savePreferences(Request req) {
        String seat = req.oneOf("seatPref", "Aisle", "Window", "Extra Legroom");
        String meal = req.oneOf("mealPref", "Vegetarian", "Standard", "Halal", "Gluten-free");
        return db.tx(tx -> {
            tx.update("UPDATE accounts SET seat_pref = ?, meal_pref = ? WHERE id = ?", seat, meal, req.accountId());
            return state(tx, req.accountId());
        });
    }

    Object redeemPoints(Request req) {
        return db.tx(tx -> {
            int changed = tx.update("UPDATE accounts SET points = points - ?, wallet_balance = wallet_balance + ? WHERE id = ? AND points >= ?",
                    REDEEM_POINTS, REDEEM_EUROS, req.accountId(), REDEEM_POINTS);
            if (changed == 0) throw new ApiException(409, "Not enough points for this reward.");
            Audit.add(tx, req, "POINTS_REDEEMED", REDEEM_POINTS + " points for €" + REDEEM_EUROS);
            return state(tx, req.accountId());
        });
    }
}
