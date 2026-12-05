export const TIME_CONTROLS=Object.freeze({
 blitz:{name:'Блиц',label:'1+1',base:60000,increment:60000,detail:'1 минута + 1 минута за ход'},
 standard:{name:'Стандарт',label:'10',base:600000,increment:0,detail:'10 минут без добавления'},
 long:{name:'Долгая',label:'30+30',base:1800000,increment:1800000,detail:'30 минут + 30 минут за ход'}
});
export const validControl=value=>Object.hasOwn(TIME_CONTROLS,value);
export const modeLabel=value=>validControl(value)?TIME_CONTROLS[value].name+' · '+TIME_CONTROLS[value].label:'Без часов';
export function clockRemaining(g,color,serverNow){
 if(!g||!validControl(g.time_control))return null;
 const stored=Number(color==='w'?g.clock_w_ms:g.clock_b_ms);
 const elapsed=g.status==='active'&&g.clock_turn===color&&g.turn_started_at?Math.max(0,serverNow-Date.parse(g.turn_started_at)):0;
 return Math.max(0,stored-elapsed);
}
export function formatClock(ms){
 const remaining=Math.max(0,Number(ms)||0);
 if(remaining<10000){const t=Math.ceil(remaining/100);return Math.floor(t/600)+':'+String(Math.floor(t/10)%60).padStart(2,'0')+'.'+t%10}
 const seconds=Math.ceil(remaining/1000);return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
