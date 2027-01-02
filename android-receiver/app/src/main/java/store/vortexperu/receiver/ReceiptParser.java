package store.vortexperu.receiver;

import java.math.BigDecimal;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Only explicit incoming payments with the post-payment 3-digit receipt code.
 *  Formats below are provisional until checked with a redacted genuine notification.
 *  Never parse OTP, approvals, passwords, SMS, or authentication notifications.
 */
final class ReceiptParser {
    record Receipt(String firstName, int cents, String code) {}
    private static final String NAME = "([\\p{L}][\\p{L} .'-]{1,85})";
    private static final String MONEY = "S/\\s*([0-9]{1,3}(?:[.,][0-9]{2})?)(?![0-9]|[.,][0-9])";
    private static final Pattern[] INCOMING = {
        Pattern.compile("(?:^|[!¡\\n])\\s*"+NAME+"\\s+te yape[oó]\\s+"+MONEY+"(?=\\s|[.!;]|$)", Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE),
        Pattern.compile("(?:^|[!¡\\n])\\s*recibiste\\s+"+MONEY+"\\s+de\\s+"+NAME+"(?=\\s*[:;!\\n]|$)", Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE)
    };
    private static final Pattern CODE = Pattern.compile("c[oó]digo de seguridad\\s*:?\\s*([0-9]{3})(?![0-9])",Pattern.CASE_INSENSITIVE|Pattern.UNICODE_CASE);
    static Receipt parse(String content) {
        if(content==null||content.length()>600) return null;
        String lower=content.toLowerCase(Locale.ROOT);
        if(lower.matches("(?s).*(?:otp|contrase[nñ]a|inicio de sesi[oó]n|c[oó]digo de aprobaci[oó]n|c[oó]digo de validaci[oó]n|verificaci[oó]n de identidad).*"))return null;
        Matcher codes=CODE.matcher(content);
        if(!codes.find())return null;
        String code=codes.group(1);
        if(codes.find())return null;
        for(int i=0;i<INCOMING.length;i++){
            Matcher m=INCOMING[i].matcher(content);
            if(!m.find())continue;
            String name=m.group(i==0?1:2).trim().split("\\s+")[0];
            String amount=m.group(i==0?2:1);
            if(!name.matches("[\\p{L}]{2,40}"))return null;
            if(m.find())return null;
            try{
                int cents=new BigDecimal(amount.replace(',','.')).movePointRight(2).intValueExact();
                if(cents<101||cents>49999)return null;
                return new Receipt(name,cents,code);
            }catch(ArithmeticException|NumberFormatException e){return null;}
        }
        return null;
    }
}
