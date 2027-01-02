// Return only structural facts from the rendered account panel. No player
// name, UID, page HTML, cookies, response payloads or URLs are returned.
export function inspectLoginPanel(player) {
  const root=document.querySelector('#login-section');
  if(!root)return {panel:false};
  const txt=root.innerText||'';
  const input=root.querySelector('input[placeholder="Introduce el ID del jugador aquí."]');
  const button=[...root.querySelectorAll('button')].find(el=>/^(Iniciar Sesión|Log In|Sign In)$/i.test((el.innerText||'').trim()));
  const message=[...root.querySelectorAll('[role="alert"],[aria-live]')].filter(el=>el.getClientRects().length && getComputedStyle(el).visibility!=='hidden').map(el=>el.innerText||'').join(' ');
  const errorText=txt+' '+message;
  return {
    panel:true,
    inputVisible:!!input && !!input.getClientRects().length && getComputedStyle(input).visibility!=='hidden',
    inputMatches:!!input && input.value===player,
    buttonVisible:!!button && !!button.getClientRects().length && getComputedStyle(button).visibility!=='hidden',
    waiting:!!button && (button.disabled || button.getAttribute('aria-disabled')==='true' || button.getAttribute('aria-busy')==='true'),
    accountLabel:/Nombre de usuario|Username/i.test(txt),
    playerLabel:/ID de jugador|Player ID/i.test(txt),
    playerMatches:txt.match(/\b\d{8,12}\b/g)?.includes(player)===true,
    rejected:/ID (?:de jugador )?(?:inválido|no válido|incorrecto|no existe)|(?:jugador|cuenta) no (?:encontrad[oa]|existe)|invalid (?:player )?ID|player not found/i.test(errorText),
    providerError:/intenta (?:de nuevo|más tarde)|error (?:del servidor|de conexión|de red)|try again|something went wrong/i.test(errorText),
    alert:message.trim().length>0
  };
}
export function classifyLoginPanel(s) {
  if(!s?.panel)return 'PANEL_MISSING';
  if(s.rejected)return 'PROVIDER_REJECTED';
  if(s.providerError)return 'PROVIDER_ERROR';
  if(s.accountLabel && s.playerLabel && s.playerMatches && !s.inputVisible && !s.buttonVisible)return 'CONFIRMED';
  if(s.accountLabel && s.playerLabel && !s.playerMatches)return 'ACCOUNT_UNCONFIRMED';
  if(s.waiting)return 'WAITING';
  if(s.alert)return 'PROVIDER_NOTICE';
  if(s.inputVisible)return s.inputMatches?'FORM_UNCHANGED':'FORM_CLEARED';
  return 'ACCOUNT_PENDING';
}
export async function waitForLoginState(read, pause, timeout=12500, now=Date.now) {
  const end=now()+timeout;
  let state='PANEL_MISSING';
  do {
    state=classifyLoginPanel(await read());
    if(['CONFIRMED','PROVIDER_REJECTED','PROVIDER_ERROR','ACCOUNT_UNCONFIRMED','PROVIDER_NOTICE'].includes(state))return state;
    if(now()>=end)break;
    await pause(Math.min(400,Math.max(0,end-now())));
  } while(now()<=end);
  return state;
}
