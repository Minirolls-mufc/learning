/* Curated, local 3D artwork. Icon IDs are stable across devices and backups. */
(function(root){
 'use strict';
 const labels=[['math-book','数学课本'],['notebook','平板'],['abacus','口算'],['tangram','几何拼板'],['calculator','计算器'],['puzzle','思维拼图'],['storybook','阅读'],['microphone','朗读'],['memory','记忆卡'],['handwriting','写字本'],['brush','毛笔'],['checklist','检测'],['headphones','听力'],['blocks','字母积木'],['vocabulary','单词卡'],['review','订正'],['clock','数学书'],['trophy','挑战'],['rope','跳绳'],['bicycle','骑行'],['shoes','运动鞋'],['football','足球'],['goggles','游泳'],['basketball','篮球']];
 const library=labels.map(([id,name],slot)=>({id,name,slot}));
 const rules=[[/平板|网课|线上课|在线课|tablet|ipad|online.?lesson/i,'notebook'],[/数学书|数学练习册|math.*textbook/i,'clock'],[/跳绳|jump.?rope/i,'rope'],[/自行车|骑行|户外|bicycl|cycling/i,'bicycle'],[/篮球|basketball/i,'basketball'],[/足球|football|soccer/i,'football'],[/游泳|swim/i,'goggles'],[/跑步|体能|跑操|running|fitness/i,'shoes'],[/毛笔|书法|calligraphy/i,'brush'],[/错题|订正|纠错|correction/i,'review'],[/检测|测验|试卷|考试|测试|test|assessment/i,'checklist'],[/朗读|演讲|read.?aloud|speaking/i,'microphone'],[/背诵|古诗|poem|recit/i,'memory'],[/写字|书写|汉字|handwriting/i,'handwriting'],[/单词|词汇|vocab/i,'vocabulary'],[/拼读|字母|phonics|alphabet/i,'blocks'],[/听写|听力|听读|listen|dictation/i,'headphones'],[/口算|arithmetic/i,'abacus'],[/几何|图形|geometry|shape/i,'tangram'],[/思维|逻辑|logic|puzzle/i,'puzzle'],[/计算|calculat/i,'calculator'],[/数学教材|数学课本|white\s*rose|math.*book/i,'math-book'],[/阅读|读书|故事|reading|story/i,'storybook'],[/挑战|比赛|challenge/i,'trophy'],[/作业|练习|习题|应用题|workbook|practice|problem/i,'handwriting']];
 function valid(id){return library.some(x=>x.id===id)}
 function resolve(task){if(valid(task.iconId))return task.iconId;const name=task.name||task.title||'';for(const [pattern,id] of rules)if(pattern.test(name))return id;return {'math-en':'math-book','math-zh':'calculator',chinese:'storybook',english:'blocks',sport:'shoes'}[task.category]||'handwriting'}
 function art(id,cls=''){const icon=library.find(x=>x.id===id)||library[9];return `<span class="task-art ${cls}" data-icon-id="${icon.id}" style="--icon-x:${icon.slot%6*20}%;--icon-y:${Math.floor(icon.slot/6)*100/3}%" aria-hidden="true"></span>`}
 root.CheckinIcons={library,valid,resolve,art};
 if(typeof module!=='undefined'&&module.exports)module.exports=root.CheckinIcons;
})(typeof window!=='undefined'?window:globalThis);
