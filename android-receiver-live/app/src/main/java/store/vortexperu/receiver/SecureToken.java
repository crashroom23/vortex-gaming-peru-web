package store.vortexperu.receiver;
import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class SecureToken {
    private static final String KEY="vortex_pilot_token", STORE="receiver";
    private static SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias(KEY)){
            KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true).build());g.generateKey();
        }
        return (SecretKey)ks.getKey(KEY,null);
    }
    static void save(Context c,String value)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] data=cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        c.getSharedPreferences(STORE,0).edit().putString("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP))
            .putString("token",Base64.encodeToString(data,Base64.NO_WRAP)).apply();
    }
    static String read(Context c)throws Exception{
        var p=c.getSharedPreferences(STORE,0);
        String iv=p.getString("iv",null), token=p.getString("token",null);
        if(iv==null||token==null)return null;
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(iv,Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(token,Base64.NO_WRAP)),StandardCharsets.UTF_8);
    }
    static void clear(Context c){c.getSharedPreferences(STORE,0).edit().remove("iv").remove("token").apply();}
    static void status(Context c,String s){c.getSharedPreferences(STORE,0).edit().putString("status",s).apply();}
    static String status(Context c){return c.getSharedPreferences(STORE,0).getString("status","Sin actividad.");}
}
