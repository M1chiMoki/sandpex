import {replay,analyze} from './engine.js?v=67';
// This worker receives only training positions from the page. It never
// submits moves or calculates/changes any server-side rating.
self.onmessage=({data})=>{
 const {key,history,move}=data;
 try{const position=replay(history);self.postMessage({key,analysis:analyze(position,move,history.length,{maxDepth:6,budgetMs:500,maxNodes:300000})})}
 catch{self.postMessage({key,error:true})}
};
