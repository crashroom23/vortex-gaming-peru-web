// Simula exclusivamente una notificación ficticia en la base de pruebas.
// Uso: YAPE_DEVICE_TOKEN (env local) node tests/simulate-yape-pilot.mjs Carlos 1042 042
import {randomBytes} from 'node:crypto';
const token=process.env.YAPE_DEVICE_TOKEN;
const [firstName,amount,code]=process.argv.slice(2);
const cents=Number(amount);
if(!token||token.length<48||!firstName||!Number.isSafeInteger(cents)||!/^\d{3}$/.test(code||'')){
 console.error('Configura el token de pruebas y proporciona un nombre ficticio, importe exacto en céntimos y código ficticio de 3 dígitos.');process.exit(1);
}
const response=await fetch('https://preview-yape-auto.vortex-gaming-peru-web.pages.dev/api/yape-topup',{
 method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
 body:JSON.stringify({action:'receive',id:randomBytes(32).toString('hex'),firstName,cents,code,observedAt:Math.floor(Date.now()/1000)})
});
console.log('HTTP '+response.status,await response.text());if(!response.ok)process.exit(1);
