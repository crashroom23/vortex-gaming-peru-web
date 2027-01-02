package store.vortexperu.receiver;
import android.content.Context;
import org.json.JSONObject;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

final class ReceiverClient {
    static final String ENDPOINT="https://preview-yape-auto.vortex-gaming-peru-web.pages.dev/api/yape-topup";
    static int post(Context context,JSONObject payload)throws Exception{
        String key=SecureToken.read(context);
        if(key==null||key.length()<48)return 401;
        HttpsURLConnection connection=(HttpsURLConnection)new URL(ENDPOINT).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(6000);connection.setReadTimeout(6000);
            connection.setRequestMethod("POST");connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type","application/json");
            connection.setRequestProperty("Authorization","Bearer "+key);
            byte[] bytes=payload.toString().getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(bytes.length);
            try(var stream=connection.getOutputStream()){stream.write(bytes);}
            return connection.getResponseCode();
        }finally{connection.disconnect();}
    }
}
