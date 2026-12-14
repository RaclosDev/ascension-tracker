package com.ascension.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Security;
import java.security.spec.ECGenParameterSpec;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import nl.martijndwars.webpush.Notification;
import org.apache.http.client.config.RequestConfig;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/** Point 12 of the performance audit: Web Push needs its own timeouts and one reusable client. */
class PooledPushServiceTest {
    // Throwaway VAPID pair, the same one the test application.properties uses.
    private static final String VAPID_PUBLIC = "BFdRW5F2Ygk0OwRQJmOK6ZjeK3EYeV5Sv4RzDVcL0LYLzlIES9z1ii3Ruq8csTSsorj3fB9RZDo8YxFK0W4UAE8";
    private static final String VAPID_PRIVATE = "6EBeo64PVSEqrE1D23XSM4b8qF6VVhcd2A2UcFbdXRY";

    @BeforeAll
    static void provider() {
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) Security.addProvider(new BouncyCastleProvider());
    }

    private static Notification notification(int port) throws Exception {
        var generator = KeyPairGenerator.getInstance("EC", BouncyCastleProvider.PROVIDER_NAME);
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        byte[] auth = new byte[16];
        new SecureRandom().nextBytes(auth);
        return new Notification("http://127.0.0.1:" + port + "/push/abc", generator.generateKeyPair().getPublic(), auth,
                "{}".getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void productionTimeoutsAreExplicitAndFitTheCallerDeadline() {
        RequestConfig config = PooledPushService.requestConfig();
        assertThat(config.getConnectTimeout()).isEqualTo(5_000);
        assertThat(config.getConnectionRequestTimeout()).isEqualTo(5_000);
        assertThat(config.getSocketTimeout()).isBetween(1, 10_000);
    }

    @Test
    void silentPushServiceFailsOnTheReadTimeout() throws Exception {
        try (ServerSocket silent = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
             var push = new PooledPushService(VAPID_PUBLIC, VAPID_PRIVATE, "mailto:test@example.com",
                     RequestConfig.custom().setConnectTimeout(1_000).setSocketTimeout(300).build())) {
            Thread acceptor = Thread.ofVirtual().start(() -> {
                try (Socket ignored = silent.accept()) {
                    Thread.sleep(5_000); // Accepts and never answers.
                } catch (Exception ignored) { }
            });
            long started = System.nanoTime();
            var future = push.sendAsync(notification(silent.getLocalPort()));
            assertThatThrownBy(() -> future.get(5, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class)
                    .hasCauseInstanceOf(SocketTimeoutException.class);
            assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started)).isLessThan(3_000);
            acceptor.interrupt();
        }
    }

    @Test
    void consecutiveNotificationsReuseOneConnection() throws Exception {
        AtomicInteger connections = new AtomicInteger();
        try (ServerSocket server = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
             var push = new PooledPushService(VAPID_PUBLIC, VAPID_PRIVATE, "mailto:test@example.com")) {
            Thread.ofVirtual().start(() -> {
                while (!server.isClosed()) {
                    try {
                        Socket socket = server.accept();
                        connections.incrementAndGet();
                        Thread.ofVirtual().start(() -> answerCreated(socket));
                    } catch (Exception closed) {
                        return;
                    }
                }
            });
            for (int i = 0; i < 3; i++) {
                var response = push.sendAsync(notification(server.getLocalPort())).get(5, TimeUnit.SECONDS);
                assertThat(response.getStatusLine().getStatusCode()).isEqualTo(201);
            }
            assertThat(connections).hasValue(1);
        }
    }

    /** Minimal HTTP/1.1 keep-alive server: answers 201 to every request on the connection. */
    private static void answerCreated(Socket socket) {
        try (socket) {
            var in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.ISO_8859_1));
            OutputStream out = socket.getOutputStream();
            while (true) {
                String line = in.readLine();
                if (line == null) return;
                int length = 0;
                while ((line = in.readLine()) != null && !line.isEmpty()) {
                    if (line.toLowerCase().startsWith("content-length:")) length = Integer.parseInt(line.substring(15).trim());
                }
                for (int i = 0; i < length; i++) in.read();
                out.write("HTTP/1.1 201 Created\r\nContent-Length: 0\r\n\r\n".getBytes(StandardCharsets.ISO_8859_1));
                out.flush();
            }
        } catch (Exception ignored) { }
    }
}
