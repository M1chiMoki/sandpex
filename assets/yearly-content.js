export const yearlyFields=[['posts','Публикации','✎'],['photos','Фотографии','▣'],['messages','Сообщения','✉'],['likes','Получено лайков','♥'],['chess_wins','Шахматные победы','♞'],['rating','ЭЛО','✦']];
export function yearlySeason(now=new Date()){
 const y=now.getUTCFullYear(),m=now.getUTCMonth(),d=now.getUTCDate();
 const season=m===11&&d>=28?y:m===0&&d<=20?y-1:null;
 return season!==null&&season>=2026?season:null;
}
export function annualPost(data,now=new Date()){
 const current=data.year===now.getUTCFullYear(),number=new Intl.NumberFormat('ru-RU');
 const metrics=yearlyFields.filter(([key])=>Object.hasOwn(data,key)&&data[key]!==null).map(([key,title,icon])=>icon+' '+title+': '+number.format(Number(data[key])||0));
 return {title:'Мой '+data.year+' год в SandPex ♥',body:['SANDPEX · ИТОГИ '+data.year,current?'Моя статистика с начала года:':'Моя статистика за год:',...metrics,'','Каждое воспоминание имеет значение ♥',data.likes_partial?'Лайки учтены с момента начала записи их дат.':''].filter((v,i,a)=>v!==''||i!==a.length-1).join('\n')};
}
