package com.ascension.support;

import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.datasource.DelegatingDataSource;

import javax.sql.DataSource;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

/**
 * Counts the SQL statements a piece of code sends, whatever sends them (JPA or JdbcTemplate), to catch N+1 queries.
 * Import it in a test and wrap the call in {@link #count(Supplier)}: only statements prepared by the calling thread
 * while it runs are counted, so background tasks of the context do not add noise.
 */
@TestConfiguration(proxyBeanMethods = false)
public class QueryCounter {

    private static final Set<String> STATEMENTS = Set.of("prepareStatement", "createStatement", "prepareCall");
    private static final ThreadLocal<AtomicLong> COUNTER = new ThreadLocal<>();

    /** The number of statements {@code work} sent. */
    public static long count(Supplier<?> work) {
        AtomicLong counter = new AtomicLong();
        COUNTER.set(counter);
        try {
            work.get();
        } finally {
            COUNTER.remove();
        }
        return counter.get();
    }

    @Bean
    static BeanPostProcessor countingDataSource() {
        return new BeanPostProcessor() {
            @Override
            public Object postProcessAfterInitialization(Object bean, String beanName) {
                return bean instanceof DataSource source && !(bean instanceof Counting) ? new Counting(source) : bean;
            }
        };
    }

    private static final class Counting extends DelegatingDataSource {
        Counting(DataSource target) {
            super(target);
        }

        @Override
        public Connection getConnection() throws SQLException {
            return counted(super.getConnection());
        }

        @Override
        public Connection getConnection(String username, String password) throws SQLException {
            return counted(super.getConnection(username, password));
        }

        private static Connection counted(Connection connection) {
            return (Connection) Proxy.newProxyInstance(Connection.class.getClassLoader(), new Class<?>[]{Connection.class},
                    (proxy, method, args) -> {
                        AtomicLong counter = COUNTER.get();
                        if (counter != null && STATEMENTS.contains(method.getName())) counter.incrementAndGet();
                        try {
                            return method.invoke(connection, args);
                        } catch (InvocationTargetException e) {
                            throw e.getCause();
                        }
                    });
        }
    }
}
