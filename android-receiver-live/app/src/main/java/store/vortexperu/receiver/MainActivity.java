package store.vortexperu.receiver;
import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.view.WindowManager;
import android.widget.*;
import android.graphics.Color;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private TextView state;
    private EditText token;
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,WindowManager.LayoutParams.FLAG_SECURE);
        ScrollView scroll=new ScrollView(this);LinearLayout body=new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);int p=(int)(24*getResources().getDisplayMetrics().density);
        body.setPadding(p,p,p,p);body.setBackgroundColor(Color.rgb(23,15,38));scroll.addView(body);
        TextView title=new TextView(this);title.setText("VORTEX PERÚ\nReceptor Yape · Comercio");title.setTextSize(25);title.setTextColor(Color.WHITE);body.addView(title);
        TextView intro=new TextView(this);intro.setText("Solo en el teléfono del comercio. Lee exclusivamente avisos de pagos entrantes de Yape que incluyan el código del comprobante. No recopila otras notificaciones, SMS, claves ni OTP. Los avisos no reconocidos se revisan a mano. El servidor verifica y gestiona los abonos; revisa el historial de Yape.");intro.setTextColor(Color.LTGRAY);body.addView(intro);
        token=new EditText(this);token.setHint("Token exclusivo del receptor");token.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);token.setSingleLine();body.addView(token);
        button(body,"Guardar token",()->{String value=token.getText().toString().trim();if(value.length()<48||value.length()>256){message("Token de receptor inválido.");return;}
            try{SecureToken.save(this,value);token.setText("");message("Token guardado en este dispositivo.");}catch(Exception e){message("No se pudo guardar el token.");}});
        button(body,"Habilitar acceso a notificaciones",()->startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        button(body,"Probar conexión",()->new Thread(()->{try{int code=ReceiverClient.post(this,new JSONObject().put("action","ping"));message(code==200?"Servidor disponible. Comprueba el permiso de avisos.":"Servidor no disponible o token inválido.");}catch(Exception e){message("No se pudo conectar.");}}).start());
        button(body,"Ver último estado",()->message(SecureToken.status(this)));
        button(body,"Desvincular receptor",()->{SecureToken.clear(this);message("Token eliminado. Puedes retirar el permiso de notificaciones en Ajustes.");});
        state=new TextView(this);state.setTextColor(Color.WHITE);body.addView(state);setContentView(scroll);
    }
    @Override protected void onResume(){super.onResume();if(state!=null)state.setText(SecureToken.status(this));}
    private void button(LinearLayout root,String label,Runnable action){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->action.run());root.addView(b);}
    private void message(String value){runOnUiThread(()->{if(state!=null)state.setText(value);});}
}
