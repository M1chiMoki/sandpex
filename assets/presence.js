// The server heartbeat is sent once a minute; consider it current for 3 minutes.
export function chatPresence(profile,now=new Date()){
 if(!profile||profile.restricted)return {online:false,label:profile?.restricted?'Профиль ограничен':'Был(а) в сети давно'};
 if(profile.show_online===false)return {online:false,label:'Статус скрыт'};
 const seen=profile.last_seen_at?new Date(profile.last_seen_at):null;
 if(!seen||!Number.isFinite(seen.getTime()))return {online:false,label:'Был(а) в сети давно'};
 if(now.getTime()-seen.getTime()<180000)return {online:true,label:'В сети'};
 const time=seen.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}),yesterday=new Date(now);
 yesterday.setDate(now.getDate()-1);
 const today=seen.toDateString()===now.toDateString(),prior=seen.toDateString()===yesterday.toDateString();
 const date=seen.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric'});
 return {online:false,label:'Был(а) в сети '+(today?'в '+time:prior?'вчера в '+time:date+' в '+time)};
}
