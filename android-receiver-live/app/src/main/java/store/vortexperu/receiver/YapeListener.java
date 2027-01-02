package store.vortexperu.receiver;
import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

public final class YapeListener extends NotificationListenerService {
    private final java.util.concurrent.ScheduledExecutorService heartbeat=java.util.concurrent.Executors.newSingleThreadScheduledExecutor();
    private java.util.concurrent.ScheduledFuture<?> heartbeatJob;
    @Override public void onListenerConnected(){
        super.onListenerConnected();
        if(heartbeatJob!=null)heartbeatJob.cancel(false);
        heartbeatJob=heartbeat.scheduleWithFixedDelay(()->{
            try {ReceiverClient.post(this,new JSONObject().put("action","ping").put("listenerActive",true));}catch(Exception ignored){}
        },0,60,TimeUnit.SECONDS);
    }
    @Override public void onListenerDisconnected(){
        if(heartbeatJob!=null)heartbeatJob.cancel(true);
        super.onListenerDisconnected();
    }
    private static final String YAPE="com.bcp.innovacxion.yapeapp";
    private final ThreadPoolExecutor executor=new ThreadPoolExecutor(1,1,30,TimeUnit.SECONDS,new ArrayBlockingQueue<>(15),new ThreadPoolExecutor.AbortPolicy());
    private static String str(Bundle b,String key){CharSequence value=b.getCharSequence(key);return value==null?"":value.toString();}
    @Override public void onNotificationPosted(StatusBarNotification sbn){
        // Do not even inspect content from other packages or bundled summaries.
        if(sbn==null||!YAPE.equals(sbn.getPackageName())||(sbn.getNotification().flags&Notification.FLAG_GROUP_SUMMARY)!=0)return;
        if(Math.abs(System.currentTimeMillis()-sbn.getPostTime())>120000)return;
        try {
            Bundle b=sbn.getNotification().extras;
            if(b==null)return;
            String big=str(b,Notification.EXTRA_BIG_TEXT);
            String body=big.isEmpty()?str(b,Notification.EXTRA_TEXT):big;
            String title=str(b,Notification.EXTRA_TITLE);
            ReceiptParser.Receipt receipt=ReceiptParser.parse(body);
            if(receipt==null)receipt=ReceiptParser.parse(title+"\n"+body);
            if(receipt==null){
                SecureToken.status(this,"Aviso no reconocido o protegido; verifícalo manualmente en Yape.");
                return;
            }
            byte[] digest=MessageDigest.getInstance("SHA-256").digest((sbn.getKey()+"|"+sbn.getPostTime()).getBytes(StandardCharsets.UTF_8));
            StringBuilder id=new StringBuilder();
            for(byte x:digest)id.append(String.format(java.util.Locale.ROOT,"%02x",x&255));
            JSONObject event=new JSONObject().put("action","receive").put("id",id.toString())
                .put("firstName",receipt.firstName()).put("cents",receipt.cents()).put("code",receipt.code())
                .put("observedAt",sbn.getPostTime()/1000);
            executor.execute(()->{
                for(int retry=0;retry<2;retry++){
                    try {
                        int response=ReceiverClient.post(this,event);
                        if(response==200){SecureToken.status(this,"Aviso enviado a Vortex; confirma el resultado en la web.");return;}
                        if(response<500){SecureToken.status(this,"Aviso no aceptado; revisión manual.");return;}
                    }catch(Exception ignored){}
                    try{Thread.sleep(1500);}catch(InterruptedException e){Thread.currentThread().interrupt();return;}
                }
                SecureToken.status(this,"No se pudo enviar el aviso; revisión manual.");
            });
        }catch(Exception ignored){SecureToken.status(this,"Aviso no procesado; revisión manual.");}
    }
    @Override public void onDestroy(){heartbeat.shutdownNow();executor.shutdownNow();super.onDestroy();}
}
