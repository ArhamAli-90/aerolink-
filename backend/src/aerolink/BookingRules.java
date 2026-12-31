package aerolink;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Fares, flights and seats. The browser shows prices from booking-core.js; these are the same
 * rules on the server, and only these decide what a booking costs.
 * backend/test/rules-parity.test.js checks that both files agree.
 */
final class BookingRules {
    private BookingRules() {}

    record Airport(String code, String city, int mins, double lat, double lon, ZoneId zone) {}

    private record Scheduled(String id, String airlineId, String airline, String aircraft, String dep, double factor, boolean stop) {}

    record Flight(String id, String airlineId, String flightNo, String airline, String aircraft, String dep, String arr, int arrDay,
                  long depAt, long arrAt, int ecoPrice) {}

    record Tier(String key, String name, int add, int points, int bags, String bagText) {}

    private static final List<Airport> AIRPORTS = List.of(
            airport("AMS", "Amsterdam", 0, 52.31, 4.76, "Europe/Amsterdam"),
            airport("BCN", "Barcelona", 135, 41.3, 2.08, "Europe/Madrid"),
            airport("LIS", "Lisbon", 175, 38.77, -9.13, "Europe/Lisbon"),
            airport("CDG", "Paris", 80, 49.01, 2.55, "Europe/Paris"),
            airport("FCO", "Rome", 150, 41.8, 12.25, "Europe/Rome"),
            airport("JFK", "New York", 475, 40.64, -73.78, "America/New_York"),
            airport("CPH", "Copenhagen", 85, 55.62, 12.65, "Europe/Copenhagen"),
            airport("IST", "Istanbul", 205, 41.26, 28.74, "Europe/Istanbul"),
            airport("MAD", "Madrid", 160, 40.47, -3.56, "Europe/Madrid"),
            airport("DUB", "Dublin", 100, 53.42, -6.27, "Europe/Dublin"),
            airport("DXB", "Dubai", 390, 25.25, 55.36, "Asia/Dubai"),
            airport("DOH", "Doha", 380, 25.27, 51.61, "Asia/Qatar"),
            airport("LHR", "London", 75, 51.47, -0.45, "Europe/London"),
            airport("KHI", "Karachi", 455, 24.91, 67.16, "Asia/Karachi"),
            airport("LHE", "Lahore", 440, 31.52, 74.4, "Asia/Karachi"),
            airport("ISB", "Islamabad", 435, 33.55, 72.83, "Asia/Karachi"));

    private static final List<Scheduled> SCHEDULE = List.of(
            new Scheduled("KL", "AIR-KL", "KLM · AeroLink", "Boeing 737-800", "07:20", 1, false),
            new Scheduled("EK", "AIR-EK", "Emirates", "Airbus A380-800", "10:05", 1.19, false),
            new Scheduled("QR", "AIR-QR", "Qatar Airways", "Airbus A350-1000", "13:40", 0.87, true),
            new Scheduled("LH", "AIR-LH", "Lufthansa", "Airbus A321-200", "15:30", 1.08, false),
            new Scheduled("PK", "AIR-PK", "Pakistan International Airlines", "Boeing 777-200ER", "17:15", 1.32, false),
            new Scheduled("BA", "AIR-BA", "British Airways", "Boeing 747-400", "21:50", 0.8, false));

    static final Map<String, Tier> TIERS = Map.of(
            "light", new Tier("light", "Light", 0, 1240, 0, "Cabin bag only"),
            "flex", new Tier("flex", "Flex", 46, 1860, 1, "1 × 23kg"),
            "comfort", new Tier("comfort", "Comfort+", 120, 2480, 2, "2 × 23kg"),
            "business", new Tier("business", "Business", 364, 3720, 2, "2 × 32kg"));

    /** Seats shown as already sold on every flight. */
    static final Set<String> SOLD_SEATS = Set.of(
            "6C", "6D", "7C", "7D", "8B", "8E", "9D", "9F", "10C", "10D", "11C", "11D", "12C", "12D", "12E",
            "13C", "13D", "14D", "14E", "15C", "15F", "16C", "16D", "17C", "17F", "18C", "18D", "19C", "19D", "20C", "20E");

    private static final Pattern SEAT = Pattern.compile("[12][ABEF]|([6-9]|1[0-9]|20)[A-F]");

    private static Airport airport(String code, String city, int mins, double lat, double lon, String zone) {
        return new Airport(code, city, mins, lat, lon, ZoneId.of(zone));
    }

    static Airport airport(String code) {
        return AIRPORTS.stream().filter(a -> a.code.equals(code)).findFirst()
                .orElseThrow(() -> new ApiException(400, "Choose a city from the list."));
    }

    static long hash(String text) {
        int h = (int) 2166136261L;
        for (int i = 0; i < text.length(); i++) h = (h ^ text.charAt(i)) * 16777619;
        return Integer.toUnsignedLong(h);
    }

    static long distanceKm(Airport a, Airport b) {
        double r = Math.PI / 180;
        double lat = StrictMath.sin(((b.lat - a.lat) * r) / 2);
        double lon = StrictMath.sin(((b.lon - a.lon) * r) / 2);
        double s = lat * lat + StrictMath.cos(a.lat * r) * StrictMath.cos(b.lat * r) * (lon * lon);
        return Math.round(12742 * StrictMath.asin(Math.sqrt(s)));
    }

    private static int routeMins(Airport from, Airport to) {
        if (from.code.equals("AMS")) return to.mins;
        if (to.code.equals("AMS")) return from.mins;
        return (int) Math.round((40 + distanceKm(from, to) / 13.3) / 5) * 5;
    }

    private static double dayFare(Airport from, Airport to, LocalDate date) {
        double base = 75 + distanceKm(from, to) * 0.065;
        double swing = 0.86 + (hash(from.code + to.code + date) % 32) / 100.0;
        double weekend = date.getDayOfWeek().getValue() >= 5 ? 1.1 : 1;
        return base * swing * weekend;
    }

    /** Everything on sale for a route and day. airlines: rows of the airlines table in sort order. */
    static List<Flight> flights(Airport from, Airport to, LocalDate date, List<Map<String, Object>> airlines) {
        List<Flight> list = new ArrayList<>();
        double base = dayFare(from, to, date);
        long routeNo = 100 + (hash(from.code + to.code) % 140) * 6;
        for (int i = 0; i < SCHEDULE.size(); i++) {
            Scheduled s = SCHEDULE.get(i);
            boolean paused = airlines.stream().anyMatch(a -> s.airlineId.equals(a.get("id")) && !"ACTIVE".equals(a.get("status")));
            if (!paused) list.add(flight(s, "AX " + (routeNo + i), from, to, date, base));
        }
        int n = 0;
        for (Map<String, Object> a : airlines) {
            String id = (String) a.get("id");
            if (!"ACTIVE".equals(a.get("status")) || SCHEDULE.stream().anyMatch(s -> s.airlineId.equals(id))) continue;
            Scheduled s = new Scheduled(id, id, (String) a.get("name"), (String) a.get("aircraft"),
                    String.format("%02d:35", 8 + n % 12), ((Number) a.get("baseFare")).doubleValue() / 150, false);
            list.add(flight(s, (String) a.get("flightNo"), from, to, date, base));
            n++;
        }
        return list;
    }

    private static Flight flight(Scheduled s, String flightNo, Airport from, Airport to, LocalDate date, double base) {
        long depAt = date.atTime(LocalTime.parse(s.dep)).atZone(from.zone).toInstant().toEpochMilli();
        long arrAt = depAt + (routeMins(from, to) + (s.stop ? 120 : 0)) * 60_000L;
        var arrival = Instant.ofEpochMilli(arrAt).atZone(to.zone);
        return new Flight(s.id, s.airlineId, flightNo, s.airline, s.aircraft, s.dep, arrival.toLocalTime().toString().substring(0, 5),
                (int) ChronoUnit.DAYS.between(date, arrival.toLocalDate()), depAt, arrAt, (int) Math.max(49, Math.round(base * s.factor)));
    }

    static String localTime(long at, ZoneId zone) {
        return Instant.ofEpochMilli(at).atZone(zone).toLocalTime().toString().substring(0, 5);
    }

    static String checkSeat(Object seat) {
        if (!(seat instanceof String s) || !SEAT.matcher(s).matches()) throw new ApiException(400, "Choose a seat from the seat map.");
        return s;
    }

    private static int row(String seat) {
        return Integer.parseInt(seat.substring(0, seat.length() - 1));
    }

    static boolean isBusinessSeat(String seat) {
        return row(seat) <= 2;
    }

    static boolean seatAllowed(String seat, String fareKey) {
        return isBusinessSeat(seat) == fareKey.equals("business");
    }

    static int seatPrice(String seat, String fareKey) {
        if (!fareKey.equals("light")) return 0;
        int row = row(seat);
        if (row <= 8) return 14;
        if (row == 11 || row == 12) return 22;
        return row <= 17 ? 6 : 0;
    }

    static int total(Flight flight, Tier tier, List<String> seats, String memberTier) {
        int fees = seats.stream().mapToInt(s -> seatPrice(s, tier.key)).sum();
        int discount = memberTier.equals("GOLD") || memberTier.equals("PLATINUM") ? 12 : 0;
        return (flight.ecoPrice + tier.add + 31) * seats.size() + fees - discount;
    }

    static String gate(Airport from, String flightNo, LocalDate date) {
        long h = hash(flightNo + date);
        return from.code.equals("AMS") ? "D" + (16 + (h % 8) * 2) : "ABC".charAt((int) (h % 3)) + String.valueOf(1 + h % 38);
    }

    static int belt(String flightNo, Airport to) {
        return (int) (1 + hash(flightNo + to.code) % 12);
    }

    /** Member level for a points total. Spending points never lowers a level already earned. */
    static String tierFor(int points, String current) {
        if (points >= 50_000 || current.equals("PLATINUM")) return "PLATINUM";
        return points >= 10_000 || current.equals("GOLD") ? "GOLD" : "MEMBER";
    }

    /** Prints fares for the parity test: one line per flight. */
    public static void main(String[] args) {
        List<Map<String, Object>> airlines = List.of(Map.of("id", "AIR-TK-1", "status", "ACTIVE", "name", "Test", "aircraft", "B787", "baseFare", 165, "flightNo", "TK 1952"));
        LocalDate start = LocalDate.parse(args[0]);
        StringBuilder out = new StringBuilder();
        for (Airport from : AIRPORTS) {
            for (Airport to : AIRPORTS) {
                if (from == to) continue;
                for (int day = 0; day < 330; day += 7 + (int) (hash(from.code + to.code) % 5)) {
                    LocalDate date = start.plusDays(day);
                    for (Flight f : flights(from, to, date, airlines)) {
                        out.append(String.join("|", from.code, to.code, date.toString(), f.id, f.flightNo, f.dep, f.arr, "" + f.arrDay, "" + f.depAt, "" + f.arrAt,
                                "" + f.ecoPrice, gate(from, f.flightNo, date), "" + belt(f.flightNo, to), localTime(f.depAt - 40 * 60_000, from.zone))).append('\n');
                    }
                }
            }
        }
        System.out.print(out);
    }
}
