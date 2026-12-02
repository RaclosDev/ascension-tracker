package com.ascension.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class FcmSenderTest {

    private static String serviceAccount(KeyPair keys) {
        String pem = "-----BEGIN PRIVATE KEY-----\n"
                + Base64.getMimeEncoder().encodeToString(keys.getPrivate().getEncoded())
                + "\n-----END PRIVATE KEY-----\n";
        return new ObjectMapper().createObjectNode()
                .put("project_id", "ascension-test")
                .put("client_email", "fcm@ascension-test.iam.gserviceaccount.com")
                .put("private_key", pem)
                .toString();
    }

    private static KeyPair keys() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        return generator.generateKeyPair();
    }

    @Test
    @DisplayName("Sin cuenta de servicio no envía nada")
    void disabledWithoutServiceAccount() {
        FcmSender sender = new FcmSender("");
        assertThat(sender.isEnabled()).isFalse();
        assertThat(sender.send("fcm-token:" + "a".repeat(40), "{}", 60)).isEqualTo(FcmSender.Result.FAILED);
    }

    @Test
    @DisplayName("Una cuenta de servicio ilegible deja los avisos nativos apagados")
    void invalidServiceAccount() {
        assertThat(new FcmSender("{\"project_id\":\"x\"}").isEnabled()).isFalse();
        assertThat(new FcmSender("no-es-json").isEnabled()).isFalse();
    }

    @Test
    @DisplayName("Acepta la cuenta de servicio en JSON o en base64")
    void acceptsJsonOrBase64() throws Exception {
        String json = serviceAccount(keys());
        assertThat(new FcmSender(json).isEnabled()).isTrue();
        String base64 = Base64.getEncoder().encodeToString(json.getBytes(StandardCharsets.UTF_8));
        assertThat(new FcmSender(base64).isEnabled()).isTrue();
    }

    @Test
    @DisplayName("Firma la petición del token OAuth con la clave de la cuenta de servicio")
    void signsAssertion() throws Exception {
        KeyPair keys = keys();
        FcmSender sender = new FcmSender(serviceAccount(keys));
        String jwt = sender.assertion(Instant.ofEpochSecond(1_000));
        String[] parts = jwt.split("\\.");
        assertThat(parts).hasSize(3);

        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(keys.getPublic());
        verifier.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        assertThat(verifier.verify(Base64.getUrlDecoder().decode(parts[2]))).isTrue();

        JsonNode claims = new ObjectMapper().readTree(Base64.getUrlDecoder().decode(parts[1]));
        assertThat(claims.get("iss").asString()).isEqualTo("fcm@ascension-test.iam.gserviceaccount.com");
        assertThat(claims.get("aud").asString()).isEqualTo("https://oauth2.googleapis.com/token");
        assertThat(claims.get("exp").asLong()).isEqualTo(4_600);
    }

    @Test
    @DisplayName("Distingue un móvil que ya no existe de un fallo pasajero")
    void mapsResponses() {
        FcmSender sender = new FcmSender("");
        assertThat(sender.result(200, "{}")).isEqualTo(FcmSender.Result.SENT);
        assertThat(sender.result(404, "{\"error\":{\"status\":\"NOT_FOUND\"}}")).isEqualTo(FcmSender.Result.GONE);
        assertThat(sender.result(400, "{\"details\":[{\"errorCode\":\"UNREGISTERED\"}]}"))
                .isEqualTo(FcmSender.Result.GONE);
        assertThat(sender.result(400, "The registration token is not a valid FCM registration token"))
                .isEqualTo(FcmSender.Result.GONE);
        assertThat(sender.result(503, "")).isEqualTo(FcmSender.Result.FAILED);
        assertThat(sender.result(401, "")).isEqualTo(FcmSender.Result.FAILED);
    }

    @Test
    @DisplayName("Solo los endpoints fcm-token: con un token válido van por FCM")
    void endpoints() {
        String token = "c1:" + "A".repeat(30);
        assertThat(FcmSender.isNativeEndpoint(FcmSender.endpointFor(token))).isTrue();
        assertThat(FcmSender.isNativeEndpoint("https://fcm.googleapis.com/fcm/send/x")).isFalse();
        assertThat(FcmSender.isValidToken(token)).isTrue();
        assertThat(FcmSender.isValidToken("corto")).isFalse();
        assertThat(FcmSender.isValidToken("a".repeat(30) + "/../")).isFalse();
        assertThat(new FcmSender("").sendData("https://x", Map.of(), 1)).isEqualTo(FcmSender.Result.FAILED);
    }
}
