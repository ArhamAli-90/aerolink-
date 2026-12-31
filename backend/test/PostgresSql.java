import java.sql.DriverManager;

/** Runs one SQL statement for the tests: java -cp "backend/lib/*" backend/test/PostgresSql.java host:port/db "SQL" */
public class PostgresSql {
    public static void main(String[] args) throws Exception {
        try (var connection = DriverManager.getConnection("jdbc:postgresql://" + args[0] + "?sslmode=disable", "postgres", "test"); var statement = connection.createStatement()) {
            statement.execute(args[1]);
        }
    }
}
