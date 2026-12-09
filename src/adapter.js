DATA.R.items=[...CORPUS.R,...CORPUS.syn];
DATA.R.syn=CORPUS.syn; DATA.R.paras=CORPUS.paras;
DATA.R.synParas=CORPUS.paras.map(p=>({para:p.id,qs:p.qs.map((_,i)=>i)}));
DATA.R.wpairs=[]; DATA.R.pairs=[];
DATA.W.items=CORPUS.W; DATA.W.para=CORPUS.wp;
const writingGapHints=new Map(CORPUS.wt.rounds.flatMap(r=>r.fill_pages.flatMap(p=>p.exampleAssignment.map(a=>[a.id,a.answer]))));
for(const it of DATA.W.items)if(it.gap)it.gap.hint=writingGapHints.get(it.id);
Object.keys(ITEM).filter(k=>k.startsWith('R:')||k.startsWith('W:')).forEach(k=>delete ITEM[k]);
['R','W'].forEach(s=>DATA[s].items.forEach(it=>ITEM[s+':'+it.id]=it));
DATA.W.para.forEach(q=>{ITEM['W:'+q.id]=q;PTYPE[q.type]=q.type;q.traps.forEach(t=>PTAG[t[1]]=t[1]);});
RTOPIC.eco[0]='生态环保'; RTOPIC.health=['医疗健康','Health & medicine','医'];
TOPIC_UI.R.map.health=['c_member','#df798c'];
Object.entries(CORPUS.wtmap).forEach(([name,key])=>{WTOPIC[key][0]=name;WTOPIC[key][1]=[...new Set(CORPUS.wh.filter(b=>b.category===name).map(b=>b.subtopic))];});
SUBJ.R.set='293 核心词 · 1,276 主题词 · 同义替换消消乐 · 313 段落';
SUBJ.W.set='300 核心词 · 160 Task 1 表达 · 887 话题词 · 142 段落题';
ZONE.R[0][2]='293 词 · 30 组 · 认识、词义与例句选词';
ZONE.R[1][2]='8 大主题 · 1,276 条 · PDF 原序 91 组';
ZONE.R[2][2]='同义替换 · 剑 10–21 阅读真题 · 按册闯关';
ZONE.W[0][2]='300 核心词 + 160 Task 1 表达';
ZONE.W[1][2]='6 大类 · 28 个子话题 · 887 条 · 73 组';
ZONE.W[2][2]='142 道段落构建题 · 36 组 · 选句、排序与解析';
S.set.size.R=DATA.R.items.length; S.set.size.W=DATA.W.items.length;

// The source edition splits the former sets at different boundaries. Preserve old checkpoints separately.
if(S.writingTopicEdition!=='pdf-887'){
 const oldProgress={};
 for(const field of ['sets','part']){
  const records=S[field]||{};
  for(const key of Object.keys(records)){
   if(!key.startsWith('W:wh_'))continue;
   (oldProgress[field]||={})[key]=records[key];
   delete records[key];
  }
 }
 if(Object.keys(oldProgress).length)S.previousWritingTopicSets=oldProgress;
 S.writingTopicEdition='pdf-887';
 save();
}

if(S.readingTopicEdition!=='pdf1276'){
 const previous={};
 for(const field of ['sets','part'])for(const key of Object.keys(S[field]||{})){
  if(key.startsWith('R:rt_')){(previous[field]||={})[key]=S[field][key];delete S[field][key];}
 }
 if(Object.keys(previous).length)S.previousReadingTopicSets=previous;
 S.readingTopicEdition='pdf1276';save();
}

// Task 2 now uses one set per Cambridge volume. Restore checkpoints only for identical sets.
if(S.writingParagraphEdition!=='c5-21'){
 const matchingSets={"4": 7, "9": 13};
 const previous={};
 for(const field of ['sets','part']){
  const active=S[field]||{};
  const moved={};
  for(const key of Object.keys(active)){
   const match=/^W:wp2:(\d+)$/.exec(key);
   if(!match)continue;
   (previous[field]||={})[key]=active[key];
   const next=matchingSets[match[1]];
   if(next!==undefined)moved['W:wp2:'+next]=active[key];
   delete active[key];
  }
  Object.assign(active,moved);
 }
 if(Object.keys(previous).length)S.previousWritingParagraphSets=previous;
 S.writingParagraphEdition='c5-21';
 save();
}

// Small-essay sets changed from chart types to Cambridge volumes. Keep the original records by set.
if(S.writingTaskOneEdition!=='c5-21'){
 const previous={};
 for(const field of ['sets','part']){
  const active=S[field]||{};
  for(const key of Object.keys(active)){
   if(!/^W:wp1:\d+$/.test(key))continue;
   (previous[field]||={})[key]=active[key];
   delete active[key];
  }
 }
 if(Object.keys(previous).length)S.previousWritingTaskOneSets=previous;
 S.writingTaskOneEdition='c5-21';save();
}

const baseChartHTML=chartHTML;
chartHTML=c=>c&&c.kind==='image'?`<figure class="pchart" style="margin:12px 0"><img src="${c.src}" alt="${esc(c.alt)}" style="display:block;width:100%;height:auto;max-height:480px;object-fit:contain"></figure>`:baseChartHTML(c);
const baseRevealHTML=revealHTML;
revealHTML=(q,ok,note)=>baseRevealHTML(q,ok,note).replaceAll('7 分范文','参考段落')+`<p class="small muted">${esc(q.source||'')}</p>`;
const baseCardHTML=cardHTML;
cardHTML=(s,it)=>{
 if(s==='R'&&it.sourceExamples?.length){
  const examples=it.sourceExamples.map(row=>`<div class="grpbox"><b>${esc(row.word)}</b> · 第 ${row.page} 页<div>${esc(row.example)}</div><div class="small muted">${esc(row.translation)}</div>${row.editorialNote?'<div class="small muted">'+esc(row.editorialNote)+'</div>':''}</div>`).join('');
  return baseCardHTML(s,it)+(it.synNote?'<p class="small">'+esc(it.synNote)+'</p>':'')+`<details><summary>查看 PDF 例句与译文</summary>${examples}</details>`;
 }
 if(s==='W'&&it.k==='topic'&&it.sourceNo){
  const different=it.sourceWord!==it.w||it.sourceGloss!==it.zh;
  const note=it.usageNote?'<p class="small">'+esc(it.usageNote)+'</p>':'';
  const raw=different?'<div class="grpbox"><div class="difflab">原书词条</div><b>'+esc(it.sourceWord)+'</b> · '+esc(it.sourceGloss)+'</div>':'';
  return baseCardHTML(s,it)+raw+note+'<p class="small muted">《雅思写作话题高频词汇》正文第 '+it.sourcePage+' 页 · 第 '+it.sourceNo+' 条</p>';
 }
 return baseCardHTML(s,it)+(it.source?`<p class="small muted" style="margin-top:12px">出处：${esc(it.source)}</p>`:'');
};

const baseBuildMods=buildMods;
buildMods=function(){
 const M=baseBuildMods(),get=(s,id)=>M[s].find(m=>m.id===id);
 const rSpec=(b,path)=>({kind:'path',path,ids:b.items.map(x=>x.id),rs:path==='Rcore'?10:5,batch:b,short:""});
 get('R','rcore').sets=()=>CORPUS.rb.map(b=>rSpec(b,'Rcore'));
 get('R','rcore').desc='293 个核心词 · 30 组 · 使用配套选项';
 Object.entries(CORPUS.rt).forEach(([name,key])=>get('R','rt_'+key).sets=()=>CORPUS.topic_practice_sets.filter(group=>group.topic===name).map(group=>({kind:'path',path:'Rtopic',ids:group.ids,rs:5,short:'PDF 原序'})));
 get('R','locate').sets=()=>DATA.R.paras.map((p,i)=>({kind:'readingPara',para:p.id,ids:p.qs.map(q=>q.item),short:"段落 "+(i+1),sub:p.source}));
 get('R','pairs').sets=()=>CORPUS.sb.flatMap(b=>b.rounds.map(r=>({kind:'readingPairs',ids:r.answer_pairs.map(p=>p[0]),short:"第 "+r.number+" 轮"})));
 get('W','wcore').sets=()=>CORPUS.wc.map(b=>({kind:'path',path:'Wcore',ids:b.items,rs:5,short:b.title}));
 get('W','wt1').sets=()=>CORPUS.wt.sets.map(b=>{const rounds=b.round_ids.map(id=>CORPUS.wt.rounds.find(r=>r.round_id===id));return {kind:'path',path:'Wt1',ids:rounds.flatMap(r=>r.recognition_and_matching),rr:rounds.map(r=>r.recognition_and_matching),importRounds:rounds,short:b.category};});
 Object.entries(CORPUS.wtmap).forEach(([name,key])=>get('W','wh_'+key).sets=()=>CORPUS.wh.filter(b=>b.category===name).map(b=>({kind:'path',path:'Wtopic',ids:b.rounds.flatMap(r=>r.items),rr:b.rounds.map(r=>r.items),importRounds:b.rounds,short:b.title||b.subtopic,sub:b.subtopic})));
 [1,2].forEach(tk=>get('W','wp'+tk).sets=()=>CORPUS.pg.filter(b=>b.task==='Task '+tk).map(b=>({kind:'para',idx:b.items.map(id=>DATA.W.para.findIndex(q=>q.id===id)),short:b.title})));
 return M;
};
MODS=null;
const baseSetQueue=setQueue;
setQueue=function(s,spec){
 if(spec.path==='Rtopic'){
  const queue=[], rounds=chunkEven(spec.ids,5);
  for(const [rd,ids] of rounds.entries()){
   queue.push({kind:'deck',id:'deck',ids:[...ids],st:1,att:1,i:0,kn:[],rd});
   for(const st of [2,3])for(const id of ids)queue.push(Object.assign(T(id,'practice',st),{rd}));
  }
  return {queue,rounds:rounds.length>1?rounds.length:0};
 }
 if(spec.kind==='readingPara')return {queue:DATA.R.paras.find(p=>p.id===spec.para).qs.map((q,i)=>({id:spec.para+'#'+i,kind:'practice',st:5,att:1,para:spec.para,qi:i})),rounds:0};
 if(spec.kind==='readingPairs')return {queue:[grpT(spec.ids,7,null)],rounds:0};
 if(spec.path==='Wt1'&&spec.importRounds){const queue=[];spec.importRounds.forEach((r,rd)=>{
   const ids=r.recognition_and_matching;
   queue.push({kind:'deck',id:'deck',ids,st:1,att:1,i:0,kn:[],rd},grpT(ids,4,rd));
   r.fill_pages.forEach(p=>{const t=p.items.length>1?grpT(p.items,6,rd):T(p.items[0],'practice',6);t.rd=rd;queue.push(t);});
   if(r.conversion.length){const t=r.conversion.length>1?grpT(r.conversion,7,rd):T(r.conversion[0],'practice',7);t.rd=rd;queue.push(t);}
 });return {queue,rounds:spec.importRounds.length};}
 if(spec.path==='Wtopic'&&spec.importRounds){
  const queue=[];
  spec.importRounds.forEach((r,rd)=>{
   queue.push({kind:'deck',id:'deck',ids:r.items.slice(),st:1,att:1,i:0,kn:[],rd});
   for(const stage of [8,9,3]){
    const ids=stage===3?r.spelling:r.items;
    for(const id of ids)queue.push(Object.assign(T(id,'practice',stage),{rd}));
   }
  });
  return {queue,rounds:spec.importRounds.length};
 }
 const out=baseSetQueue(s,spec);
 if(spec.batch)out.queue.forEach(t=>{const q=spec.batch.items.find(x=>x.id===t.id);if(q)t.sourceQuestion=q;});
 return out;
};
function importedQuestion(t,it){
 const ref=SES?.setRef;
 if(ref?.s==='R' && (ref.mid==='rcore'||ref.mid.startsWith('rt_'))){
  const spec=modOf('R',ref.mid)?.sets()[ref.i];
  const current=spec?.batch?.items.find(row=>row.id===it.id);
  if(current)return current;
 }
 return it.questions||t.sourceQuestion;
}
R2=function(t,it){const q=importedQuestion(t,it).meaning_question;t._calm=t.v==='calm'||!it.tp;t._opts=shuffle(q.options.map(o=>({txt:o.text,ok:o.id===q.correct_id})));
 return `<div class="row"><div class="s-title">词义快选 · 选出词义</div><span class="spacer"></span>${t._calm?'<span class="chip">不限时</span>':timerHTML()}</div><div class="bigcard" style="text-align:center"><div class="word">${esc(it.w)}</div><div class="ipa">${esc(it.pos)}</div></div>${optHTML(t._opts.map(o=>o.txt))}`;};
R8=function(t,it){const lv=exTier(t,it);t.lvc=lv;const config=importedQuestion(t,it);const q=lv<2?config.simple_example_question:config.example_question;t._opts=shuffle(q.options.map(o=>({txt:o.text,ok:o.id===q.correct_id})));
 return `<div class="s-title">例句选词 · ${lv<2?"简单例句":"标准例句"}</div><div class="bigcard"><div class="sentence">${esc(q.prompt).replace('___','<span class="blank">______</span>')}</div></div>${lv===0?`<div class="opts">${t._opts.map((o,i)=>`<button class="opt c${i%4+1} en" data-i="${i}"><span class="okey">${i+1}</span><span class="ow">${esc(o.txt)}<small class="ozh">${esc(item('R',q.options.find(x=>x.text===o.txt).id).zh)}</small></span></button>`).join('')}</div>`:optHTML(t._opts.map(o=>o.txt),'en')}`;};
R3=function(t,it){const qs=importedQuestion(t,it).context_questions;const q=qs[(t.kind==='check'?1:Math.floor(Math.random()*qs.length))%qs.length];t._c={s:q.prompt,o:[q.correct_text,...q.options.filter(v=>v!==q.correct_text)],why:q.explanation};t._o=shuffle([...t._c.o]);t._mode='zh';
 return `<div class="row"><div class="s-title">句内选义 · 选择本句中的意思</div><span class="spacer"></span>${timerHTML()}</div><div class="bigcard"><div class="sentence">${hl(q.prompt)}</div></div>${optHTML(t._o)}`;};
// Review choices come from a vetted matching round, never random synonyms.
R6=function(t,it){const b=CORPUS.sb.find(b=>b.items.some(x=>x.id===it.id));const round=b.rounds.find(r=>r.answer_pairs.some(p=>p[0]===it.id));t._opts=shuffle(round.answer_pairs.map(p=>({txt:item('R',p[0]).b,ok:p[0]===it.id})));
 return `<div class="s-title">同义快选 · 题干里会怎么改写？</div><div class="bigcard"><div class="word">${esc(it.a)}</div></div>${optHTML(t._opts.map(o=>o.txt),'en')}`;};
const baseW2=W2;
W2=function(t,it){if(!it.questions)return baseW2(t,it);const q=it.questions;t._opts=shuffle(q.options.map(o=>({txt:o.text,ok:o.id===q.correct_option_id})));
 return `<div class="s-title">中文选词 · 选出对应的英文</div><div class="bigcard"><div class="zh">${esc(it.zh)}</div><div class="ipa">${esc(it.pos)}</div>${writingContext(it)}</div>${optHTML(t._opts.map(o=>o.txt),'en')}`;};
W8=function(t,it){
 t._opts=shuffle([{txt:it.w,ok:true},...it.meaningOptions.map(txt=>({txt,ok:false}))]);
 return '<div class="s-title">看中文，选出英文</div><div class="bigcard"><div class="zh">'+esc(it.zh)+'</div><div class="ipa">'+esc(it.pos)+'</div>'+writingContext(it)+'</div>'+optHTML(t._opts.map(o=>o.txt),'en');
};
const topicCloze=W9;
bindTask.W9=t=>chooseBind(t,{err:"用词或搭配错误",show:it=>hl(it.cs||it.ex),note:it=>esc(it.cw||"")});
RENDER.W[9]=(t,it)=>topicCloze(t,it).replace('哪个词放进去是地道的搭配？','按词条含义选出符合语境和句法的表达').replace('<div class="sentence">','<div class="small muted">'+esc(it.zh)+'</div><div class="sentence">');
RENDER.R[2]=R2;RENDER.R[3]=R3;RENDER.R[6]=R6;RENDER.R[8]=R8;RENDER.W[2]=W2;RENDER.W[8]=W8;
const baseR5=R5;
R5=function(t,it){const html=baseR5(t,it);const p=DATA.R.paras.find(p=>p.id===t.para)||DATA.R.paras.find(p=>p.qs.includes(t._q));return html+`<p class="small muted">${p.source?esc(p.source)+' · ':''}自编定位题</p>`;};
RENDER.R[5]=R5;

document.documentElement.dataset.corpusVersion="2026-12-07-listening-practice";
