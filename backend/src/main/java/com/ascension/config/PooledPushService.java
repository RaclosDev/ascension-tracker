package com.ascension.config;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.concurrent.Future;
import nl.martijndwars.webpush.Encoding;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.HttpResponse;
import org.apache.http.client.config.RequestConfig;
import org.apache.http.impl.nio.client.CloseableHttpAsyncClient;
import org.apache.http.impl.nio.client.HttpAsyncClients;
import org.jose4j.lang.JoseException;

/**
 * Web Push sender that keeps one HTTP client for the whole application.
 *
 * <p>The library's {@link PushService#sendAsync(Notification, Encoding)} builds a new Apache async
 * client (connection pool and I/O reactor threads) for every notification and leaves every timeout
 * unset, so only the caller's {@code future.get(...)} stopped a silent push service. This one signs
 * and encrypts the request with the library ({@link #preparePost}) and sends it through a shared
 * client with explicit connect, pool and read timeouts.
 */
public class PooledPushService extends PushService implements AutoCloseable {

    /** Push services answer in well under a second; a few seconds is plenty to open a TLS connection. */
    static final int CONNECT_TIMEOUT_MS = 5_000;
    /** Waiting for a free pooled connection: the pool is sized to the push executor, so this is rare. */
    static final int POOL_TIMEOUT_MS = 5_000;
    /** Silence on an open connection. Matches the caller's overall deadline (app.push.http-timeout-sec). */
    static final int READ_TIMEOUT_MS = 10_000;

    private final CloseableHttpAsyncClient client;

    public PooledPushService(String publicKey, String privateKey, String subject) throws GeneralSecurityException {
        this(publicKey, privateKey, subject, requestConfig());
    }

    PooledPushService(String publicKey, String privateKey, String subject, RequestConfig timeouts) throws GeneralSecurityException {
        super(publicKey, privateKey, subject);
        this.client = HttpAsyncClients.custom()
                .useSystemProperties()
                .setDefaultRequestConfig(timeouts)
                // The push executor runs at most 16 deliveries at once; most go to a handful of hosts.
                .setMaxConnTotal(32)
                .setMaxConnPerRoute(16)
                .build();
        this.client.start();
    }

    static RequestConfig requestConfig() {
        return RequestConfig.custom()
                .setConnectTimeout(CONNECT_TIMEOUT_MS)
                .setConnectionRequestTimeout(POOL_TIMEOUT_MS)
                .setSocketTimeout(READ_TIMEOUT_MS)
                .build();
    }

    @Override
    public Future<HttpResponse> sendAsync(Notification notification, Encoding encoding)
            throws GeneralSecurityException, IOException, JoseException {
        return client.execute(preparePost(notification, encoding), null);
    }

    /** Spring calls it when the context closes (inferred destroy method). */
    @Override
    public void close() throws IOException {
        client.close();
    }
}
