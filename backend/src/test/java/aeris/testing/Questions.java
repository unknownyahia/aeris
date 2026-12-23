package aeris.testing;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;

/** Counts how often something asks the database. A page that asks once for every line gets slow with the customer. */
public final class Questions {
    private static final ThreadLocal<int[]> COUNT = new ThreadLocal<>();

    private Questions() {}

    public static int of(Runnable work) {
        COUNT.set(new int[1]);
        try {
            work.run();
            return COUNT.get()[0];
        } finally {
            COUNT.remove();
        }
    }

    static Connection counted(Connection connection) {
        int[] count = COUNT.get();
        if (count == null) return connection;
        return (Connection)
                Proxy.newProxyInstance(
                        Questions.class.getClassLoader(),
                        new Class<?>[] {Connection.class},
                        (proxy, method, args) -> {
                            if (method.getName().equals("prepareStatement")) count[0]++;
                            try {
                                return method.invoke(connection, args);
                            } catch (InvocationTargetException problem) {
                                throw problem.getCause();
                            }
                        });
    }
}
