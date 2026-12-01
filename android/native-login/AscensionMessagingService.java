package es.raclos.ascension.twa;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/**
 * Muestra los avisos que el servidor envía por Firebase Cloud Messaging. Llevan el mismo JSON que los
 * avisos web ({@code title}, {@code body}, {@code tag} y {@code url}), así que se pintan igual que en
 * {@code frontend/src/sw.ts}: el fin del descanso entre series y los seguimientos con el entrenador.
 *
 * <p>Este archivo vive en {@code android/native-login/} del repositorio: {@code apply.mjs} lo copia
 * al proyecto que genera Bubblewrap.
 */
public class AscensionMessagingService extends FirebaseMessagingService {
    private static final String TAG = "AscensionAvisos";
    private static final Pattern PROBE = Pattern.compile(
            "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
            Pattern.CASE_INSENSITIVE);
    private static final String REST_TAG = "ascension-rest-timer";
    /** Un aviso de descanso que sigue ahí diez minutos después ya no sirve. */
    private static final long REST_TIMEOUT_MS = 10 * 60 * 1000;

    @Override
    public void onNewToken(String token) {
        NativePush.saveToken(this, token);
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        // Consulta silenciosa del servidor: la web quiere saber si los avisos siguen activados.
        String probe = message.getData().get("estado");
        if (probe != null) {
            if (PROBE.matcher(probe).matches()) {
                post("/api/push/native-state",
                        "{\"probe\":\"" + probe + "\",\"enabled\":" + NativePush.enabled(this) + "}");
            }
            return;
        }
        String raw = message.getData().get("payload");
        if (raw == null || !NativePush.enabled(this)) return;
        JSONObject data;
        try {
            data = new JSONObject(raw);
        } catch (Exception e) {
            Log.w(TAG, "Aviso con un formato que no se entiende");
            return;
        }

        NativePush.ensureChannel(this);
        String tag = data.optString("tag", "ascension");
        boolean rest = tag.startsWith(REST_TAG);
        String path = GoogleSignInActivity.safeReturnPath(data.optString("url", rest ? "/workout" : "/dashboard"));
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(NativePush.ORIGIN + path));
        open.setClass(this, LauncherActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pending = PendingIntent.getActivity(this, tag.hashCode(), open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String title = data.optString("title", "");
        String body = data.optString("body", "");
        NotificationCompat.Builder notification = new NotificationCompat.Builder(this, NativePush.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification_icon)
                .setContentTitle(title.isEmpty() ? "Ascension" : title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(rest ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setContentIntent(pending);
        if (rest) notification.setTimeoutAfter(REST_TIMEOUT_MS);
        try {
            // Los descansos comparten tarjeta: el siguiente sustituye al anterior.
            NotificationManagerCompat.from(this).notify(rest ? REST_TAG : tag, 1, notification.build());
        } catch (SecurityException e) {
            Log.w(TAG, "Sin permiso para mostrar el aviso");
        }
    }

    private void post(String path, String json) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(NativePush.ORIGIN + path).openConnection();
            connection.setConnectTimeout(5_000);
            connection.setReadTimeout(5_000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body);
            }
            connection.getResponseCode();
        } catch (Exception e) {
            Log.w(TAG, "No se pudo contestar al servidor");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
