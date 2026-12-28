// A small pilot on the free plan: limit starts globally, even across edge locations.
export const DAILY_LIMIT=8;
export const COOLDOWN_MS=65000;
export function reserve(previous,now) {
  const day=new Date(now).toISOString().slice(0,10);
  const count=previous?.day===day ? previous.count : 0;
  if(previous?.nextAt>now)return {ok:false,reason:'cooldown',state:previous};
  if(count>=DAILY_LIMIT)return {ok:false,reason:'daily',state:previous};
  return {ok:true,state:{day,count:count+1,nextAt:now+COOLDOWN_MS}};
}
