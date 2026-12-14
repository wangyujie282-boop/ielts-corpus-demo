const listening = CORPUS.listening;
// Map the reviewed recordings by worksheet ID. Keep the original clip when present.
for(const word of [...listening.words,...listening.scenes]){
  const rec=listening.recordings[word.id];
  for(const field of ["wordAudio","contextAudio"]) if(rec?.[field])word[field]=rec[field].key;
}
for(const m of listening.maps){
  const intro=listening.recordings[m.id+"/intro"];
  if(intro)m.introAudio=intro.audio.key;
  for(const q of m.qs)if(listening.recordings[q.id])q.audio=listening.recordings[q.id].audio.key;
}
for(const v of listening.mapv){
  const clip=listening.recordings[v.dg+"/example"];
  if(clip)v.exampleAudio=clip.audio.key;
}
// REF_LEVEL_UI_V1
const refLevels=(CORPUS.strategy.ref||[]).some(r=>r.level!=null);
if(refLevels){
  const rows=CORPUS.strategy.ref, positions=new Set();
  const valid=rows.length===96 && new Set(rows.map(r=>r.id)).size===96 && rows.every(r=>{
    const slot=r.group+":"+r.sortOrder;
    if(!Number.isInteger(r.group)||r.group<1||r.group>16 ||
       r.level!==(r.group<=6?1:r.group<=11?2:3) ||
       !Number.isInteger(r.sortOrder)||r.sortOrder<1||r.sortOrder>6||positions.has(slot))return false;
    positions.add(slot);return true;
  });
  if(!valid)CORPUS.strategy.ref=[];
}
// Anchor the question to the unambiguous possessive in the supplied recording.
const football=CORPUS.strategy.ref.find(r=>r.id==="L-R0023");
if(football && football.s.some(([,line])=>line.includes("their children"))){
  football.q="Whose children were expected to learn valuable lessons from football?";
  football.o[football.a]="The parents who contacted the schools";
  football.tw=["their"];football.rf=["parents"];
}
const priorRefSamples=DATA.L.drills.ref.items;
if(!Array.isArray(CORPUS.strategy.ref) || !CORPUS.strategy.ref.every(r=>/^L-R\d{4}$/.test(r.id))){
  CORPUS.strategy.ref=[]; // Missing workbook data must not make the embedded demos scorable.
}
for(const [station,rows] of Object.entries(CORPUS.strategy))DATA.L.drills[station].items=rows;
// Keep the original indices: saved queues and historical logs refer to D0, D1, ...
const turnHeld=t=>t.dk==="turn" && DATA.L.drills.turn.items[t.di]?.scoreHold;
const reviewedDrillStations=new Set(["num","date","letter","plural"]);
// Fine records retain their absolute D indices and original archive tracks.
const fineExcludedParts = new Set(listening.fineExcludedParts || []);
const heldFineIndex = di => {
  const row = DATA.L.fine2[di];
  return row?.src === "jj" && fineExcludedParts.has(row.record?.split("-Q")[0]);
};
const heldFineTask = t => t?.dk === "fine2" && heldFineIndex(t.di);
const heldReviewedDrill=t=>heldFineTask(t)||t&&reviewedDrillStations.has(t.dk)&&DATA.L.drills[t.dk].items[t.di]?.scoreHold===true;
const recordBeforeDrillHolds=record;
record=function(t,res){
  if(SES?.subj==="L"&&heldReviewedDrill(t))return;
  return recordBeforeDrillHolds(t,res);
};
const openScoredListeningSession=openSession;
openSession=function(){
  if(SES?.subj==="L" && (SES.drill==="fine2" || SES.queue.some(t=>t.dk==="fine2"))){
    const q=SES.queue, gone=new Set(q.filter(heldFineTask).map(t=>t.id));
    const fineMid=SES.setRef?.mid;
    const fineOnly=SES.drill==="fine2" || (q.length && q.every(t=>t.dk==="fine2"));
    // Completed results can refer to a removed card no longer in the saved queue.
    SES.res=SES.res.filter(r=>{
      const di=/^D(\d+)$/.exec(r.item);
      return !(di && heldFineIndex(+di[1]) &&
        (r.module ? /^f_.*_jj$/.test(r.module) : fineOnly || gone.has(r.item) && !fineMid));
    });
    if(heldFineTask(q[SES.pos+1]))SES.draft="";
    SES.pos-=q.slice(0,SES.pos+1).filter(heldFineTask).length;
    SES.queue=q.filter(t=>!heldFineTask(t));
    if(SES.pos+1>=SES.queue.length && !SES.res.some(r=>r.first)){
      SES.noScorableDrill=true;
      if(SES.setRef)delete S.part[SES.setRef.s+":"+fineMid+":"+SES.setRef.i];
      if(SES.mode==="session")S.saved=null;
      save();
    }
  }
  if(SES?.subj==="L"&&SES.queue.some(heldReviewedDrill)){
    const old=SES.queue,held=old.filter(heldReviewedDrill);
    if(heldReviewedDrill(old[SES.pos+1]))SES.draft="";
    SES.pos-=old.slice(0,SES.pos+1).filter(heldReviewedDrill).length;
    SES.queue=old.filter(t=>!heldReviewedDrill(t));
    // Only unfinished results of this drill are in scope; D indices repeat across stations.
    SES.res=SES.res.filter(r=>!held.some(t=>t.dk===(r.module||SES.setRef?.mid||SES.drill)&&r.item===t.id));
    if(SES.pos+1>=SES.queue.length&&!SES.res.some(r=>r.first))SES.noScorableDrill=true;
  }
  if(SES?.subj==="L"&&!SES.queue.length&&reviewedDrillStations.has(SES.drill))SES.noScorableDrill=true;
  if(SES?.subj==="L" && SES.queue.some(turnHeld)){
    const old=SES.queue;
    SES.pos-=old.slice(0,SES.pos+1).filter(turnHeld).length;
    SES.queue=old.filter(t=>!turnHeld(t));
  }
  return openScoredListeningSession();
};
// A partially completed old set contains results marked with the incorrect keys.
// Preserve the checkpoint rather than mixing old and corrected marks in one result.
if(!S.turnScoringEdition){
  const old=Object.entries(S.part||{}).filter(([k])=>k.startsWith("L:turn:"));
  if(old.length){
    S.turnCheckpointsBeforeKeyCorrection=Object.fromEntries(old);
    for(const [k] of old)delete S.part[k];
  }
  S.turnScoringEdition=1;save();
}
for(const [index,q] of DATA.L.drills.map.items.entries()){
  const clip=listening.recordings["地图方位样例-"+(index+1)]?.audio;
  if(clip?.text===q.s)q.audio=clip.key;
}
for(const [index,q] of DATA.L.dict.entries()){
  const clip=listening.recordings["精听样例-"+(index+1)]?.audio;
  if(clip?.text===q.s)q.audio=clip.key;
}
for(const d of DATA.L.fine2){
  const clip=Object.entries(listening.recordings).find(([id,v])=>id.startsWith("样例-"+d.src+"-"+d.cat+"-")&&v.audio.text===d.s);
  if(clip)d.audio=clip[1].audio.key;
}
DATA.L.items = listening.words.map(it=>it.zh?.endsWith("（原回忆措辞）")
  ? {...it,zh:it.zh.replace(/（原回忆措辞）$/,"")} : it);
// Limit spelling alternatives to the isolated task. Sentence keys and audio stay intact.
for(const it of DATA.L.items){
  const bare=it.w.replace(/^(?:the|an?) /i,"");
  if(it.id.startsWith("jj-") && bare!==it.w){
    it.spellingTarget=bare;
    it.isolatedSpellingForms=[...new Set([it.w,...(it.acc||[])].flatMap(v=>[v,v.replace(/^(?:the|an?) /i,"")]))];
    it.zh=it.zh.replace(/（含(?:a|an|the)）$/,"");
  }
  if(["north-west","hard-working"].includes(it.w))
    it.isolatedSpellingForms=[it.w,it.w.replace("-",""),...(it.acc||[])];
}
const sceneKeys = Object.fromEntries(Object.entries(SCN).map(([key,[name]]) => [name.replace("讲座 · ",""),key]));
DATA.L.scene = listening.scenes;
for (const it of DATA.L.scene) it.sk = sceneKeys[it.scene];
for (const key of Object.keys(ITEM)) if (key.startsWith("L:")) delete ITEM[key];
for (const it of [...DATA.L.items,...DATA.L.scene]) ITEM["L:"+it.id] = it;
for(const [old,id] of Object.entries(listening.aliases)) ITEM["L:"+old]=ITEM["L:"+id];
for (const [key, questions] of Object.entries(listening.drills)) DATA.L.drills[key].items = questions;
// Append question indices for saved queues, but display the new groups first.
const mixedStations = new Map();
if (listening.mixed1214) {
  Object.assign(listening.tracks,listening.mixed1214.tracks);
  for (const station of ["date","letter"]) {
    const items=DATA.L.drills[station].items;
    const added=listening.mixed1214[station];
    const base=items.length;
    DATA.L.drills[station].items=items.concat(added);
    mixedStations.set(station,{base,groups:added.length/10});
    if (!S.originalAudio1214) {
      const prefix="L:"+station+":";
      for (const records of [S.sets,S.part]) {
        const old=Object.keys(records).filter(k=>k.startsWith(prefix)&&/^\d+$/.test(k.slice(prefix.length)));
        for (const key of old.sort((a,b)=>Number(b.slice(prefix.length))-Number(a.slice(prefix.length)))) {
          records[prefix+(Number(key.slice(prefix.length))+added.length/10)]=records[key];
          delete records[key];
        }
      }
    }
  }
  if(!S.originalAudio1214){
    // Pre-release business checkpoints referred to example cards at different indices.
    // Archive those attempts instead of marking the new recorded set complete.
    for(const field of ["sets","part"]){
      for(const key of Object.keys(S[field]).filter(k=>/^L:f_biz_(jj|jy):\d+$/.test(k))){
        (S.businessExamples??={sets:{},part:{}})[field][key]=S[field][key];
        delete S[field][key];
      }
    }
    S.originalAudio1214=true;save();
  }
}
for (const [index,clip] of Object.entries(listening.consoleMap)) {
  const q=DATA.L.drills.map.items[index];
  if(q?.s===clip.s)q.audio=clip.audio;
}
const paraphrasePrompts={
  "05/L-P0199":["Where will readers find news of the gold brooch when the exhibition opens?","说话人提到电视和报纸。题目问读者能在哪里读到报道，展签介绍的是其他展品。"],
  "05/L-P0204":["Which phrase means that a problem may be dismissed as unimportant?","discounted as trivial 表示被当成小事忽略。"],
  "05/L-P0213":["Which phrase describes foliage that keeps its colour throughout the seasons?","stay green all year round 表示四季常青。"],
  "05/L-P0214":["Which phrase means that growers are paid once a year?","growers 指种植者，once a year 对应 annual，receive a payment 表示收到款项。"]
};
DATA.L.para = listening.para.map(q=>{
  const prompt=paraphrasePrompts[q.audio];
  return prompt?{...q,stem:prompt[0],why:prompt[1]}:q;
});
MAPVOC.splice(0, MAPVOC.length, ...listening.mapv);
MAPS.splice(0, MAPS.length, ...listening.maps);
// These two labels are baked into the original drawings. Keep the routes and pins intact.
const mapCaptions={
  "Riverside Town Centre":'<rect x="180" y="196" width="120" height="28" fill="#ded7c8"/><text x="238" y="215" text-anchor="middle" fill="#504c40" font-size="14" font-weight="800">HIGH STREET</text>',
  "City Museum · Ground Floor":'<rect x="330" y="380" width="108" height="20" rx="5" fill="#fffaf1"/><text x="335" y="395" font-size="14" font-weight="900" fill="#b62943">You are here</text>'
};
for (const m of MAPS) m.draw = () => `<image href="${m.image}" width="640" height="420"/>${mapCaptions[m.title]||""}`;
const previousDiagram = vocDiagram;
vocDiagram = key => {
  const v = MAPVOC.find(v=>v.dg===key);
  if(!v)return previousDiagram(key);
  const img=`<img alt="${esc(v.zh)}" src="${v.image}" style="max-width:220px">`;
  return v.genericDiagram?`<figure>${img}<figcaption>方位示意图；地标与例句不同。</figcaption></figure>`:img;
};
const fineCats = Object.fromEntries(FINE_CATS.map(([key,name]) => [name,key]));
const importedCats=new Set(listening.fine.map(r=>fineCats[r.scene]));
importedCats.add("loc");
DATA.L.fine2 = DATA.L.fine2.filter(d => d.src !== "jj" || !importedCats.has(d.cat));
const officialCats=new Set((listening.cambridge||[]).map(r=>fineCats[r.scene]));
if((listening.cambridge||[]).some(r=>r.locGroup))officialCats.add("loc");
const insuranceComplete=(listening.extraFine||[]).some(r=>r.scene==="保险"&&r.group==="01");
for (const r of [...listening.fine,...(listening.extraFine||[]),...(listening.cambridge||[])]) {
  function add(cat, group, question) {
    const d = parseFine(cat,r.src==="jy"?"jy":"jj",[r.lines,question,r.part]);
    Object.assign(d,{record:r.id,group,audio:r.audio,maskEcho:r.maskEcho,sourceLabel:r.source});
    DATA.L.fine2.push(d);
  }
  const [cueLabel,cue]=r.scenePrompt||["题面线索",r.question];
  add(fineCats[r.scene],insuranceComplete&&r.src!=="jy"&&r.scene==="保险"&&r.group==="01（待补）"?"01":r.group,cue||"");
  if(cue&&!cue.includes("_"))DATA.L.fine2.at(-1).cueLabel=cueLabel;
  if (r.locGroup) add("loc",r.locGroup,r.question);
}
// Returning learners keep their current batch membership when using the default order.
if (!S.previousListeningOrder) {
  const progressKeys=[...Object.keys(S.part||{}),...Object.keys(S.sets||{})];
  S.previousListeningOrder=Object.fromEntries(Object.keys(listening.oldGroups)
    .filter(mid=>progressKeys.some(key=>key.startsWith("L:"+mid+":"))).map(mid=>[mid,true]));
  save();
}
// Keep a learner's place when a workbook group is divided into smaller sets.
function moveSceneCheckpoint(key,ids,part){
  if(!Array.isArray(part.queue))return;
  const members=new Set(ids),queue=[];
  let pos=0;
  part.queue.forEach((task,i)=>{
    let next=task,passed=i<part.pos;
    if(Array.isArray(task.ids)){
      const keep=task.ids.filter(id=>members.has(id));
      if(!keep.length)return;
      const offset=task.ids.slice(0,task.i||0).filter(id=>members.has(id)).length;
      if(i===part.pos&&offset===keep.length)passed=true;
      next={...task,ids:keep,i:Math.min(offset,keep.length-1),kn:(task.kn||[]).filter(id=>members.has(id)),un:(task.un||[]).filter(id=>members.has(id))};
    }else if(!members.has(task.id))return;
    queue.push({...next});if(passed)pos++;
  });
  if(!queue.length)return;
  const res=(part.res||[]).filter(r=>members.has(r.item));
  if(pos===queue.length){
    if(!S.sets[key]){
      const graded=res.filter(r=>r.first&&r.kind!=="retry"),score=graded.length?Math.round(100*graded.filter(r=>r.ok).length/graded.length):0;
      S.sets[key]={done:score>0,n:1,last:score,best:score,day:part.day};
    }
    return;
  }
  if(pos===0&&!queue[0].i&&!res.length)return;
  const rounds=[...new Set(queue.map(t=>t.rd).filter(v=>v!=null))];
  for(const t of queue)if(t.rd!=null)t.rd=rounds.length>1?rounds.indexOf(t.rd):null;

  S.part[key]={...part,queue,pos,res,rounds:rounds.length>1?rounds.length:0};
}
const previousListeningMods = buildMods;
const originalListeningDrill=drillHTML;
drillHTML=function(t){
  if(heldReviewedDrill(t))return '<p>此题待核，暂不计分。</p>';
  let html=originalListeningDrill(t);
  const q=DATA.L.drills[t.dk]?.items?.[t.di];
  if(!q?.reviewedHint)return html;
  const old=listeningDrillType(t.dk,q), prior=esc(old.endsWith("名词")?"名词":old);
  const hint=esc(t.dk==="plural"?"名词":q.reviewedHint);
  return html.replace('填'+prior+'</span>','填'+hint+'</span>').replace('placeholder="'+prior+'" aria-label="'+prior+'"','placeholder="'+hint+'" aria-label="'+hint+'"');
};
TIERS.L.adv[2]="目标 7 分及以上 · 高阶词义与听写难点";
buildMods = function() {
  const all = previousListeningMods();
  const get = id => all.L.find(m => m.id === id);
  for(const [tier,oldIds] of Object.entries(listening.oldGroups)){
    const seen=new Set(oldIds);
    // Recover the pre-challenge batches before removing moved items, so set indices remain stable.
    const extra=DATA.L.items.filter(it=>!seen.has(it.id)&&(it.challenge&&(tier==="basic"||tier==="adv")?tier==="basic":it.tiers.includes(tier))).map(it=>it.id);
    // Keep saved set indices: remove reassigned words in place, append their new set last.
    const fromOtherLevel=new Set(tier==="adv"?listening.oldGroups.basic:tier==="basic"?listening.oldGroups.adv:[]);
    const spec=ids=>({kind:"path",path:tier==="adv"?"L4":"L4e",rs:5,ids});
    const sets=[...chunkEven(oldIds,15),...chunkEven(extra.filter(id=>!fromOtherLevel.has(id)),15),
      ...chunkEven(extra.filter(id=>fromOtherLevel.has(id)),15)].map(ids=>ids.filter(id=>item("L",id).tiers.includes(tier))).filter(ids=>ids.length).map(spec);
    if(tier==="adv") for(const ids of chunkEven(listening.challengeOrder,15)){
      const skills=[...new Set(ids.map(id=>item("L",id).challenge.skill))];
      sets.push({...spec(ids),short:"冲 7 分听写",sub:skills.join(" · ")});
    }
    get(tier).sets=orderedListeningSets(tier,sets);
  }
  for(const k of ["num","date","letter"]){
    const mix=mixedStations.get(k);
    const old=listening.oldDrillSizes[k], ix=listening.drills[k].map((_,i)=>i);
    const sets=[...chunkEven(ix.slice(0,old),SET_MAX.drill),...chunkEven(ix.slice(old),SET_MAX.drill)].map(idx=>({kind:"drill",drill:k,idx}));
    if(mix){
      sets.forEach((s,i)=>s.sub="自编练习 · 第 "+(i+1)+" 组");
      const first=Array.from({length:mix.groups},(_,i)=>({
        kind:"drill",drill:k,sub:"原音混编 · 第 "+(i+1)+" 组",
        idx:Array.from({length:10},(_,j)=>mix.base+i*10+j)
      }));
      sets.unshift(...first);
    }
    get(k).sets=()=>sets;
  }
  // Filter within each old set without reindexing the bank or later set checkpoints.
  for(const k of reviewedDrillStations){
    const m=get(k),original=m.sets;
    m.sets=()=>original().map(set=>({...set,idx:set.idx.filter(di=>!heldReviewedDrill({dk:k,di}))}));
  }
  get("sound").sets = () => stageSets("L",DATA.L.items.filter(it=>it.dis.length),2);
  function grouped(rows, key, spec) {
    const groups = new Map();
    rows.forEach((r,i) => {const k=key(r);if (!groups.has(k)) groups.set(k,[]);groups.get(k).push(i);});
    return [...groups.values()].map(spec);
  }
  const migrateScenes=!S.sceneGroupingV2;
  for(const m of all.L.filter(m=>m.group==="scene")){
    const rows=DATA.L.scene.filter(it=>it.sk===m.id.slice(3));
    const groups=grouped(rows,it=>it.group,idx=>idx);
    const sets=[];
    const old=groups.map((_,i)=>{
      const key="L:"+m.id+":"+i;
      return {done:S.sets[key],part:S.part[key]};
    });
    if(migrateScenes)groups.forEach((_,i)=>{
      const key="L:"+m.id+":"+i;
      delete S.sets[key];delete S.part[key];
    });
    groups.forEach((indices,i)=>{
      const bySubscene=grouped(indices.map(n=>rows[n]),it=>it.sub||"",ix=>ix.map(n=>rows[indices[n]].id));
      for(const ids of chunkEven(bySubscene.flat(),15)){
        const key="L:"+m.id+":"+sets.length;
        sets.push({kind:"path",path:"Lsc",sceneWords:true,rs:5,ids,short:"",sub:rows[indices[0]].scene});
        if(!migrateScenes)continue;
        if(old[i].done)S.sets[key]={...old[i].done};
        if(old[i].part)moveSceneCheckpoint(key,ids,old[i].part);
      }
    });
    m.sets=()=>sets;
  }
  if(migrateScenes){S.sceneGroupingV2=true;save();}
  for(const [key,rows] of Object.entries(CORPUS.strategy)){
    get(key).sets=()=>grouped(rows,q=>q.group,idx=>({kind:"drill",drill:key,idx:idx.filter(i=>!rows[i].scoreHold),sub:"第 "+rows[idx[0]].group+" 组"})).filter(g=>g.idx.length);
  }
  if(MAPS.length>6||MAPVOC.length>18){
    const vsets=(start,end)=>chunkEven(MAPVOC.map((_,i)=>i).slice(start,end),9).map(idx=>({kind:"drill",drill:"mapv",idx,sub:"环节一 · 方位词汇",short:"方位词"}));
    const msets=(start,end)=>chunkEven(MAPS.map((_,i)=>i).slice(start,end),2).map(ms=>({kind:"drill",drill:"mapq",maps:ms,idx:[],sub:"环节二 · "+ms.map(i=>MAPS[i].type).join(" + "),short:ms.map(i=>MAPS[i].type).join("+")}));
    get("map").sets=()=>[...vsets(0,18),...msets(0,6),...vsets(18),...msets(6)];
  }
  for (const m of all.L.filter(m=>m.group==="finesub" && (m.src==="jj" && importedCats.has(m.cat)||m.src==="jy"&&officialCats.size))) {
    m.sets = () => {
      const indices = DATA.L.fine2.map((d,i)=>d.cat===m.cat && d.src===m.src && d.record?i:-1).filter(i=>i>=0);
      return grouped(indices,i=>DATA.L.fine2[i].group,ix=>({kind:"drill",drill:"fine2",idx:ix.map(i=>indices[i])}));
    };
  }
  return all;
};
MODS=null;
const oldDimension=dimVal;
dimVal=(it,k)=>k==="tier"&&it.tiers?it.tiers.map(t=>TIERS.L[t][0]):oldDimension(it,k);
const originalProgress=P;
P=(s,id)=>originalProgress(s,s==="L"?(listening.aliases[id]||id):id);
if(!S.answerCoverageEdition){
  for(const [alias,id] of Object.entries(listening.aliases)){
    const a=S.prog.L[alias],b=S.prog.L[id];
    if(!a)continue;
    if(!b||a.level>b.level||(a.level===b.level&&(a.r??-1)>(b.r??-1)))S.prog.L[id]={...a};
    const merged=S.prog.L[id];
    merged.errors=Math.max(a.errors||0,b?.errors||0);
    merged.successes=[...new Set([...(a.successes||[]),...(b?.successes||[])])];
  }
  S.answerCoverageEdition=1;save();
}
const priorEntryDrawer=openWord;
openWord=function(s,id){
  const it=item(s,id);
  if(s!=="L"||!it?.tiers)return priorEntryDrawer(s,id);
  overlay(`<div class="scrim" data-close></div><aside class="drawer" role="dialog" aria-label="词条详情">
    <div class="row"><span class="chip L">${it.tiers.map(t=>TIERS.L[t][0]).join(" · ")}</span><span class="spacer"></span><button class="btn sm ghost" data-close>关闭</button></div>
    <div class="word">${esc(it.w)}</div><div class="ipa">${esc(it.ipa)} · ${esc(it.pos)}</div><div class="zh">${esc(it.zh)}</div>
    <button class="play soft" data-listen-id="${esc(it.id)}" data-say="${esc(it.spoken||it.w)}" type="button">发音</button>
    ${it.sent?`<button class="play soft" data-listen-id="${esc(it.id)}" data-lines="${esc(JSON.stringify(it.cx))}" data-say="" type="button">听语境</button><p>${esc(cxScript(it))}</p>`:""}
    <dl class="fields">${[["形式",it.form],["场景",it.scene],["语境","Part "+it.part],["易错点",it.traps.join("、")],["发音提示",it.studyNote?.startsWith("字母名音标")?it.studyNote:""]].filter(x=>x[1]).map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></aside>`);
};
SUBJ.L.set="分级词汇 · 场景词汇 · 专项练习 · 机经原音精听";
S.set.size.L=DATA.L.items.length;
if (!S.listeningEdition) {
  // Sample set positions do not identify the corresponding delivered exercise.
  const prior = {sets:{},part:{}};
  for (const name of ["sets","part"]) for (const key of Object.keys(S[name])) {
    if (key.startsWith("L:")) {prior[name][key]=S[name][key];delete S[name][key];}
  }
  if (S.saved?.subj==="L") {prior.saved=S.saved;S.saved=null;}
  S.previousListeningSample=prior;S.listeningEdition=1;save();
}

// A range request transfers one MP3. Local HTML loads the same pack through a script.
const offlineClips = new Map();
let localPack = null;
window.ieltsAudioPack = clips => { offlineClips.clear();for (const [k,v] of Object.entries(clips)) offlineClips.set(k,v); };
async function audioSource(key, signal) {
  const [pack,start,length]=listening.tracks[key];
  const url=new URL("audio/"+pack,document.baseURI).href;
  if (location.protocol==="file:") {
    if (!offlineClips.has(key)) {
      if (localPack) await localPack;
      if (!offlineClips.has(key)) {
        localPack=new Promise((resolve,reject)=>{
          const script=document.createElement("script");script.src=url;
          script.onload=()=>{script.remove();resolve();};script.onerror=()=>{script.remove();reject(new Error("audio pack"));};
          document.head.append(script);
        });
        try {await localPack;} finally {localPack=null;}
      }
    }
    return "data:audio/mpeg;base64,"+offlineClips.get(key);
  }
  const response=await fetch(url,{headers:{Range:`bytes=${start}-${start+length-1}`},signal});
  if (!response.ok) throw new Error("audio "+response.status);
  const text=await response.text();
  const clip=response.status===206?text:text.slice(start,start+length);
  if (clip.length!==length) throw new Error("incomplete audio");
  return "data:audio/mpeg;base64,"+clip;
}
let recording=null;
function stopRecording() {
  if (!recording) return;
  const p=recording;recording=null;p.controller.abort();p.player.pause();
  p.btn?.classList.remove("on");
  if(activeSpeech===p){activeSpeech=null;mixFx();}
}
async function playRecording(keys, opt={}) {
  stopRecording();synth?.cancel();
  const p={btn:opt.btn,controller:new AbortController(),player:new Audio()};
  recording=p;
  try {
    const playAt = async i => {
      const src=await audioSource(keys[i],p.controller.signal);
      if (recording!==p || (p.btn && !p.btn.isConnected)) return;
      p.player.src=src;p.player.playbackRate=opt.rate||1;
      p.player.onerror=()=>failed();
      p.player.onended=()=>{if (recording!==p) return;if(i+1<keys.length)playAt(i+1).catch(failed);else {stopRecording();opt.onend?.();}};
      activeSpeech=p;mixFx();
      await p.player.play();
      if (recording===p) p.btn?.classList.add("on");
    };
    function failed(){if(recording===p){stopRecording();toast("录音未能播放，请点播放重试。");opt.onerror?.();}}
    await playAt(0);
  } catch(err) {if(recording===p){stopRecording();toast(err.name==="NotAllowedError"?"点击播放收听录音。":"录音未能播放，请点播放重试。");opt.onerror?.();}}
}
const basicSpeak=speak;
const joined=text=>Array.isArray(text)?text.map(x=>x[1]).join(" "):text;
const wordSounds=new Map([...DATA.L.items,...DATA.L.scene].filter(it=>it.wordAudio && it.pronMode!=="letters").map(it=>[it.w.toLowerCase(),it.wordAudio]));
function listeningItem(t){
  return t && item("L",t.kind==="deck"?t.ids[t.i||0]:t.id);
}
function recordedKeys(text,t,it=listeningItem(t)) {
  if(refLevels && t?.dk==="ref"){
    const r=CORPUS.strategy.ref[t.di];
    return r?.audio && listening.tracks[r.audio] && text===joined(r.s)?[r.audio]:null;
  }
  if(t?.dk==="fine2") {const d=DATA.L.fine2[t.di];if(d.audio && text===d.s)return [d.audio];}
  if(t?.dk==="mapq"){const m=MAPS[t.di],q=m.qs[t.qi],keys=t.qi===0?[m.introAudio,q.audio]:[q.audio];return keys.every(k=>k&&listening.tracks[k])?keys:null;}
  if(t?.dk==="mapv"){const v=MAPVOC[t.di],key=text===v.ex?v.exampleAudio:v.audio;return key&&listening.tracks[key]?[key]:null;}
  const drill=t?.dk==="para"?DATA.L.para[t.di]:t?.dk==="dict"?DATA.L.dict[t.di]:DATA.L.drills[t?.dk]?.items[t.di];
  if(drill&&reviewedDrillStations.has(t?.dk)&&text===joined(drill.s))return drill.audio&&listening.tracks[drill.audio]?[drill.audio]:null;
  if(drill?.audio && text===joined(drill.s))return [drill.audio];
  if(it && (text===it.w || text===it.spoken)){
    if(it.wordAudio)return [it.wordAudio];
    if(it.pronMode==="letters")return null;
  }
  if(it?.contextAudio && text===it.sent)return [it.contextAudio];
  const word=wordSounds.get(text.toLowerCase());return word?[word]:null;
}
function reviewedMapIntro(t) {
  if(t?.dk!=="mapq"||t.qi!==0)return null;
  const m=MAPS[t.di],q=m?.qs[0];
  return q?.id==="L-MP20-Q1"&&!q.audio&&m.introAudio==="mapfix-20261210/L-MP20/intro"&&listening.tracks[m.introAudio]?m:null;
}
speak=function (text,opt={}) {
  if (opt.btn && (!opt.btn.isConnected || opt.btn.closest("[hidden]"))) return;
  if(opt.track && listening.tracks[opt.track])return playRecording([opt.track],opt);
  const drawerId=opt.btn?.dataset.listenId;
  const t=!drawerId && SES?.subj==="L"?SES.queue?.[SES.pos]:null;
  const it=drawerId?item("L",drawerId):listeningItem(t);
  const line=joined(text);
  const keys=drawerId || t?recordedKeys(line,t,it):null;
  if(keys)return playRecording(keys,{...opt,rate:t?.dk==="fine2"?fspd():opt.rate===.72?.72:1});
  const mixed=reviewedMapIntro(t);
  if(mixed&&line===mixed.intro+" "+mixed.qs[0].s){
    return playRecording([mixed.introAudio],{...opt,onend:()=>{
      if(SES?.queue?.[SES.pos]===t&&(!opt.btn||(opt.btn.isConnected&&!opt.btn.closest("[hidden]"))))basicSpeak(mixed.qs[0].s,opt);
    }});
  }
  const speech=it?.spokenCx && line===it.sent?it.spokenCx:it?.spoken && line===it.w?it.spoken:text;
  stopRecording();return basicSpeak(speech,opt);
};
for (const event of ["pagehide","hashchange"]) window.addEventListener(event,stopRecording);
document.addEventListener("visibilitychange",()=>{if(document.hidden){cancelListeningPreview();stopRecording();}});
const previousAdvance=advance,previousClose=closeSession,previousFeedback=feedback;
advance=function(){
  stopRecording();
  if(SES?.noScorableDrill){closeSession();toast("本组题目待核，未计分。");return;}
  return previousAdvance();
};
closeSession=function(){stopRecording();return previousClose();};
const reviewedParaFeedback=new Set(listening.paraReviewedExplanationIds||[]);
feedback=function(t,res,opts){
  stopRecording();
  if(SES?.subj==="L"&&heldReviewedDrill(t))return;
  if(!res.ok&&t.kind==="drill"&&t.dk==="para"){
    const d=DATA.L.para[t.di];
    if(d&&(reviewedParaFeedback.has(d.audio)||paraphrasePrompts[d.audio]))opts={...opts,note:esc(d.why)};
  }
  if(t.dk==="turn"){
    const q=DATA.L.drills[t.dk].items[t.di];
    if(q?.id && q.source){
      const answer=q.o[q.a];
      opts={...opts,show:'<span class="muted">练习答案：</span><span class="fb-w">'+esc(answer)+'</span>'};
    }
  }
  return previousFeedback(t,res,opts);
};
const detachedAudioButton=new MutationObserver(()=>{
  if(recording?.btn&&!recording.btn.isConnected)stopRecording();
});
for(const container of [$("#sBody"),$("#overlay")])detachedAudioButton.observe(container,{childList:true,subtree:true});
const origCard=cardHTML;
cardHTML=(s,it)=>origCard(s,it)+(s==="L"&&!it.wordAudio?'<small class="muted">单词发音 · 系统朗读</small>':'');
const origContext=RENDER.L[4];
RENDER.L[4]=(t,it)=>origContext(t,it)+(it.questionAudio?'<button class="linkbtn" type="button" data-question-audio>只听问句</button>':'')+(!it.contextAudio?'<small class="muted">语境音频 · 系统朗读</small>':'');
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-question-audio],[data-vocab-example],[data-fine-pause]");
  if(!b||!SES)return;
  const t=SES.queue[SES.pos];
  if(b.hasAttribute("data-question-audio")){cancelListeningPreview();playRecording([item("L",t.id).questionAudio],{btn:b});}
  if(b.hasAttribute("data-vocab-example"))speak(MAPVOC[t.di].ex,{btn:b});
  if(b.hasAttribute("data-fine-pause")&&recording){const a=recording.player;if(a.paused)a.play().catch(()=>toast("请点播放重试。"));else a.pause();}
});
const baseMapV=mapvHTML;
mapvHTML=t=>baseMapV(t)+'<button type="button" class="linkbtn" data-vocab-example>听方位词例句</button>'+(!MAPVOC[t.di].audio?'<small class="muted">系统朗读</small>':'');
const baseFine=fine2HTML;
fine2HTML=t=>{
  const d=DATA.L.fine2[t.di];
  let html=baseFine(t);
  if(d.maskEcho)html=html.replace(scriptPeek(d.s),"").replaceAll("Greenway is one word.","… is one word.");
  if(d.record==="C14-T2-P1-Q04")html=html.replace(scriptPeek(d.s),"").replaceAll("C-A-W-L-E-Y","…");

  return html+(!d.audio?'<small class="muted">系统朗读</small>':'<div class="actions"><button class="btn" data-fine-pause>暂停 / 继续</button></div>');
};
// Append at the end of src/listening.js, inside its existing adapter scope.
(() => {
  const added = new Set((listening.cambridge || []).filter(r => r.edition === "jy2").map(r => r.id));
  if (!added.size) return;
  const slots = [], rows = [];
  DATA.L.fine2.forEach((d, i) => {
    if (d.src === "jy" && d.record) { slots.push(i); rows.push(d); }
  });


  // Saved queues use absolute di, not record IDs. Keep the complete old prefix,
  // even when the delivery interleaves additions with old rows by category.
  const order = d => Number(added.has(d.record));
  rows.sort((a, b) => order(a) - order(b));
  const groups = new Map();
  rows.forEach((d, n) => {
    const i = slots[n];
    DATA.L.fine2[i] = d;
    const mid = "f_" + d.cat + "_jy";
    if (!groups.has(mid)) groups.set(mid, new Map());
    const byGroup = groups.get(mid);
    const key = d.group.replace(/\s*[（(]待补[）)]$/, "");
    if (!byGroup.has(key)) byGroup.set(key, {old: [], added: [], label: d.group});
    byGroup.get(key)[added.has(d.record) ? "added" : "old"].push(i);
  });

  // Snapshot once. In particular a new user's first completion must NOT turn
  // an eight-question set into a legacy set on the next page load.
  const first = !Array.isArray(S.jy84SplitSets);
  const split = new Set(first ? [] : S.jy84SplitSets);
  const layouts = new Map();
  const spec = (idx, sub, short) => ({kind: "drill", drill: "fine2", idx, sub, short});
  for (const [mid, groupsByName] of groups) {
    if (![...groupsByName.values()].some(g => g.added.length)) continue;
    const base = [], extra = [], newGroups = [];
    for (const [name, g] of groupsByName) {
      const key = "L:" + mid + ":" + base.length;
      const all = [...g.old, ...g.added];
      const label = "第 " + (all.length >= 8 ? name : g.label) + " 组";
      if (g.old.length && g.added.length && first && (S.sets[key]?.done || S.part[key]))
        split.add(key);
      if (g.old.length && g.added.length && split.has(key)) {
        base.push(spec(g.old, label + " · 原有 " + g.old.length + " 题", "原有题"));
        const badge = "新增 " + g.added.length + " 题";
        extra.push(spec(g.added, label + " · " + badge, badge));
      } else {
        (g.old.length ? base : newGroups).push(spec(all, label, ""));
      }
    }
    layouts.set(mid, [...base, ...extra, ...newGroups]);
  }
  if (first) { S.jy84SplitSets = [...split]; save(); }
  const priorBuild = buildMods;
  buildMods = function () {
    const all = priorBuild();
    for (const m of all.L) if (layouts.has(m.id)) m.sets = () => layouts.get(m.id);
    return all;
  };
  MODS = null;
})();

// Append after the previous edition has assigned its absolute queue indices.
const addedFineGroups=new Map();
for(const row of listening.newFine){
  const cat=fineCats[row.scene],mid="f_"+cat+"_"+row.src;
  const d=parseFine(cat,row.src,[row.lines,row.question,row.part]);
  Object.assign(d,{record:row.id,group:row.group,audio:row.audio,sourceLabel:row.source});
  if(row.audio?.startsWith("biz8/")){
    // Show editorial punctuation beside the word rather than grading it.
    for(const token of d.toks){
      if(!token.gold && /[:,]$/.test(token.w)){
        token.right=token.w.slice(-1);
        token.w=token.w.slice(0,-1);
      }
    }
  }
  if(row.audio?.startsWith("fine1212/")){
    // Quote marks around the answer are typography, not extra words to type.
    const words=[];let left="";
    for(const tk of d.toks){
      if(/^[^a-zA-Z0-9]+$/.test(tk.w)&&!tk.gold){
        if(words.at(-1)?.gold||tk.w===",")words.at(-1).right=tk.w;
        else left=tk.w;
      }else{words.push({...tk,left});left="";}
    }
    d.toks=words;
    const line=d.lines[d.k][1];
    d.chunk=line.slice(d.pre.length,line.length-d.post.length);
  }
  const i=DATA.L.fine2.push(d)-1;
  if(!addedFineGroups.has(mid))addedFineGroups.set(mid,new Map());
  const byGroup=addedFineGroups.get(mid);
  if(!byGroup.has(row.group))byGroup.set(row.group,[]);
  byGroup.get(row.group).push(i);
}
if(!S.fineDec12Split){
 S.fineDec12Split=Object.keys({...S.sets,...S.part}).filter(k=>k.startsWith("L:f_"));
 save();
}
const priorFineMods=buildMods;
buildMods=function(){
  const all=priorFineMods();
  for(const m of all.L){
    const groups=addedFineGroups.get(m.id);if(!groups)continue;
    const newIndices=new Set([...groups.values()].flat());
    // The first recorded set for a scene replaces its unnumbered prototype examples.
    const sets=m.sets().map(set=>({...set,idx:set.idx.filter(i=>
      !newIndices.has(i) && DATA.L.fine2[i].record
    )})).filter(set=>set.idx.length);
    for(const [group,idx] of groups){
      const existing=sets.find(set=>DATA.L.fine2[set.idx[0]].group.slice(0,2)===group);
      const setNumber=sets.indexOf(existing),key="L:"+m.id+":"+setNumber;
      const current=idx.filter(i=>DATA.L.fine2[i].audio?.startsWith("fine1212/"));
      if(existing&&current.length&&S.fineDec12Split.includes(key)&&!S.fineDec8Split.includes(key)){
        existing.idx.push(...idx.filter(i=>!current.includes(i)));
        sets.push({kind:"drill",drill:"fine2",idx:current,sub:"第 "+group+" 组 · 增补"});
      }else if(existing&&!S.fineDec8Split.includes(key)){
        existing.idx=[...existing.idx,...idx];existing.sub="第 "+group+" 组";
      }else sets.push({kind:"drill",drill:"fine2",idx,sub:"第 "+group+" 组"+(existing?" · 增补":"")});
    }
    m.sets=()=>sets;
  }
  return all;
};
if(!Array.isArray(S.fineDec8Split)){
  S.fineDec8Split=[...new Set([...Object.keys(S.sets||{}),...Object.keys(S.part||{})])].filter(k=>k.startsWith("L:f_"));
  save();
}
// Filter within existing sets, including location duplicates and legacy split layouts.
const beforeFinePartExclusion=buildMods;
buildMods=function(){
  const all=beforeFinePartExclusion();
  for(const m of all.L)if(m.group==="finesub" && m.src==="jj"){
    const original=m.sets;
    m.sets=()=>original().map(set=>({...set,idx:set.idx.filter(i=>!heldFineIndex(i))}));
  }
  return all;
};
MODS=null;
// Preserve recordings keyed by card ID and remap completed sets by their actual members.
const previousSampleSets=Object.fromEntries(spAllTopics().map(([topic])=>[topic,spSets(topic)]));
if(!S.speakingWorkbookEdition){
 const oldSamples=new Set(["core",...(S.olderSpeakingTopics||[])]);
 const oldDone={...(S.sp?.done||{})};
 const completedIds=new Set();
 for(const [topic] of spAllTopics()){
   const originals=previousSampleSets[topic];
   const imported=CORPUS.speaking.filter(row=>row.tp===topic&&topic!=="core").map(row=>row.id);
   const previous=[...(oldSamples.has(topic)?originals:[]),...chunkEven(imported,8)];
   previous.forEach((ids,i)=>{if(oldDone[topic+":"+i])ids.forEach(id=>completedIds.add(id));});
 }
 S.previousSpeakingCompletedSets=oldDone;
 S.sp=spState();S.sp.done={};
 for(const [topic] of spAllTopics()){
   const groups=CORPUS.speakingSets[topic];
   groups.forEach((ids,i)=>{if(ids.every(id=>completedIds.has(id)))S.sp.done[topic+":"+i]=true;});
 }
 S.speakingWorkbookEdition=1;save();
}
// Keep prior local recordings and scores, but never append obsolete sample exercises.
DATA.S.items=CORPUS.speaking;
spSets=topic=>CORPUS.speakingSets[topic]||[];

// The old listening paraphrase quizzes used the same module key and different set boundaries.
if(!S.paraphraseGameEdition){
 S.olderParaphraseProgress={sets:{},part:{}};
 for(const field of ["sets","part"])for(const key of Object.keys(S[field]||{})){
  if(!key.startsWith("L:para:"))continue;
  S.olderParaphraseProgress[field][key]=S[field][key];delete S[field][key];
 }
 S.paraphraseGameEdition=1;save();
}

// Set 1 used to hold eight unrelated demonstrations under the same storage key.
// The short-lived workbook build also wrote D<n>; use its actual responses, not positions.
if(CORPUS.strategy.ref?.length) {
  const rows=CORPUS.strategy.ref;
  if(!refLevels)for(const row of rows){
    const clip=listening.recordings[row.id]?.audio;
    if(!row.audio && clip && listening.tracks[clip.key] && clip.text===joined(row.s))row.audio=clip.key;
  }
  const indices=new Map(rows.map((r,i)=>[r.id,i]));
  function fromBank(log){
    if(indices.has(log.item))return "formal";
    const m=/^D(\d+)$/.exec(log.item);
    if(!m)return null;
    const demo=priorRefSamples[+m[1]]?.o.includes(log.resp);
    const formal=rows[+m[1]]?.o.includes(log.resp);
    return demo===formal?null:formal?"formal":demo?"demo":null;
  }
  function refIndex(log){return indices.get(log.item)??Number(log.item.slice(1));}
  function currentLog(log){return {...log,item:rows[refIndex(log)].id};}
  if(refLevels){
    // Installed inside the listening adapter, only for the three-level workbook.
    const bins = Array.from({length:16}, () => []);
    rows.forEach((r, di) => bins[r.group-1].push(di));
    const layout = bins.map((idx, i) => {
      idx.sort((a,b) => rows[a].sortOrder - rows[b].sortOrder);
      const level = rows[idx[0]].level;
      return {kind:"drill", drill:"ref", idx, level, sub:"级别 "+level+" · 第 "+(i+1)+" 组"};
    });
    const beforeRefDrill = startDrill;
    startDrill = function(k) {
      if(k!=="ref")return beforeRefDrill(k);
      SES=newSes("L","drill","专项 · "+DATA.L.drills.ref.name);SES.drill=k;
      for(const set of layout)for(const di of set.idx)
        SES.queue.push({id:rows[di].id,kind:"drill",st:0,dk:k,di,att:1});
      openSession();advance();
    };
    const priorMods = buildMods;
    buildMods = function() {
      const all = priorMods();
      all.L.find(m => m.id==="ref").sets = () => layout;
      return all;
    };
    MODS = null;

    if (!S.refLevelEdition) {
      // Never infer old group membership or correctness from revised prompts/options.
      const archive = {sets:{}, part:{}, log:[], drillLog:[]};
      const knownId = id => /^L-R\d{4}$/.test(id);
      const knownLog = l => l.module==="ref" || (!l.module && (knownId(l.item) || l.err==="指代没理清"));
      const refSid = new Set([...S.log,...S.drillLog].filter(l=>l.subj==="L" && l.sid && knownLog(l)).map(l=>l.sid));
      const mixedSid = new Set([...S.log,...S.drillLog].filter(l=>l.subj==="L" && l.module && l.module!=="ref").map(l=>l.sid));
      for (const name of ["part","sets"]) for (const k of Object.keys(S[name] || {})) {
        if (!/^L:ref:\d+$/.test(k)) continue;
        archive[name][k] = S[name][k]; delete S[name][k];
      }
      for (const name of ["log","drillLog"]) S[name] = S[name].filter(l => {
        if (l.subj!=="L" || !(knownLog(l) || (!l.module && l.mode==="drill" && refSid.has(l.sid) && !mixedSid.has(l.sid)))) return true;
        archive[name].push(l); return false;
      });
      const sv = S.saved;
      const refTask = t => t.dk==="ref" || (!t.dk && knownId(t.id));
      if (sv?.subj==="L" && (sv.drill==="ref" || sv.setRef?.mid==="ref" || sv.queue?.some(refTask))) {
        archive.saved = sv;
        const queue = (sv.queue||[]).filter(t=>!refTask(t));
        const pos = (sv.queue||[]).slice(0,sv.pos).filter(t=>!refTask(t)).length;
        if (!queue.length || pos>=queue.length) S.saved=null;
        else {
          // D<n> is not a global ID: only trim a legacy D entry if the queue establishes ownership.
          const refIds = new Set(sv.queue.filter(refTask).map(t=>t.id));
          const kept = new Set(queue.map(t=>t.id));
          const retired = id => knownId(id) || refIds.has(id) && !kept.has(id);
          S.saved = {...sv,queue,pos, draft:refTask(sv.queue[sv.pos]||{})?"":sv.draft,
            res:(sv.res||[]).filter(l=>!knownLog(l) && (l.module || !retired(l.item))),
            st:Object.fromEntries(Object.entries(sv.st||{}).filter(([id])=>!retired(id)))};
        }
      }
      S.previousRefWorkbook = archive;
      S.refWorkbookEdition = 1;
      S.refLevelEdition = 1;
      save();
    }

    // A cached permutation may have the right length but still belong to a different edition.
    function order(t,r) {
      const key = JSON.stringify([r.id,r.o]);
      if (t._refOrderKey!==key || !Array.isArray(t._ord) || t._ord.length!==r.o.length ||
          new Set(t._ord).size!==r.o.length || !t._ord.every(i=>Number.isInteger(i)&&i>=0&&i<r.o.length)) {
        t._ord=shuffle(r.o.map((_,i)=>i)); t._refOrderKey=key;
      }
      return t._ord;
    }

    function transcript(r) {
      const lines=r.s.map(([sp,text])=>({sp,text,ranges:[]}));
      const word=c=>!!c && /[\p{L}\p{N}_]/u.test(c);
      // Locate excerpts on raw text. Never run a replacement over HTML or over another mark.
      const excerpts=[...r.tw.map(s=>[s,"sgtw"]),...r.rf.map(s=>[s,"sgrf"])]
        .sort((a,b)=>b[0].length-a[0].length);
      for (const [phrase,cls] of excerpts) {
        if (!phrase) continue;
        let found=false;
        for (const fold of [false,true]) {
          const needle=fold?phrase.toLowerCase():phrase;
          for (const line of lines) {
            const text=fold?line.text.toLowerCase():line.text;
            for(let i=text.indexOf(needle);i>=0;i=text.indexOf(needle,i+1)){
              const end=i+needle.length;
              if(word(needle[0]) && word(text[i-1]) || word(needle.at(-1)) && word(text[end]))continue;
              if(line.ranges.some(([a,b])=>i<b&&end>a))continue;
              line.ranges.push([i,end,cls]); found=true; break;
            }
            if(found)break;
          }
          if(found)break;
        }
      }
      return '<div class="sgtx ref-evidence">'+lines.map(({sp,text,ranges})=>{
        let pos=0, html="";
        for(const [i,end,cls] of ranges.sort((a,b)=>a[0]-b[0])){
          html+=esc(text.slice(pos,i))+'<mark class="'+cls+'">'+esc(text.slice(i,end))+'</mark>';
          pos=end;
        }
        return '<p><b>'+esc(sp)+'</b>'+html+esc(text.slice(pos))+'</p>';
      }).join("")+'</div>';
    }

    const priorHTML=drillHTML, priorBind=bindTask.drill;
    drillHTML=function(t){
      if(t.dk!=="ref")return priorHTML(t);
      const r=rows[t.di];
      return '<div class="s-title">听完录音，选出问题所指的那一项</div><div class="bigcard">'+
        mainPlay(r.s.length>1?"播放对话":"播放独白",true)+
        '<div class="formcard ctx2"><div class="fh">Question</div><div class="fbody"><div class="gapline">'+
        esc(r.q)+'</div></div></div></div>'+optHTML(order(t,r).map(i=>r.o[i]),"en small-en");
    };
    bindTask.drill=function(t){
      if(t.dk!=="ref")return priorBind(t);
      const r=rows[t.di], ord=order(t,r);
      wireAudio(r.s,1);
      let done=false;
      bindOptions(ord.length,i=>{
        if(done)return;
        done=true;
        const opt=ord[i], ok=opt===r.a, buttons=$$("#sBody .opt");
        buttons[i].classList.add(ok?"right":"wrong");
        if(!ok)buttons[ord.indexOf(r.a)].classList.add("right");
        feedback(t,{ok,resp:r.o[opt],err:ok?null:"指代没理清"},{
          hold:true,replay:r.s,rate:1,
          show:'<span class="fb-w">'+esc(r.o[r.a])+'</span>',
          note:'<div class="sgnote ref-evidence"><span class="sgtag">'+esc(r.tp)+
            '</span><mark class="sgtw">目标词</mark> → <mark class="sgrf">指向内容</mark></div>'+transcript(r)
        });
        if(SES.setRef?.mid==="ref"){
          const cp=S.part["L:ref:"+SES.setRef.i];
          cp.pos=SES.pos+1;cp.res=SES.res;cp.combo=SES.combo;cp.best=SES.best;
          cp.refSubmitted=true;save();
        }
      });
      setKeys(K(...ord.map((_,i)=>String(i+1)))+" 选择 · "+K("Shift","空格")+" 重播");
    };
    const exitBefore=$("#sExit").onclick;
    $("#sExit").onclick=function(e){
      if(SES?.setRef?.mid==="ref" && S.part["L:ref:"+SES.setRef.i]?.refSubmitted) return closeSession();
      return exitBefore.call(this,e);
    };
  }else if(!S.refWorkbookEdition){
    const history={sets:{},part:{},log:[],drillLog:[]};
    const scoped=l=>l.subj==="L" && l.module==="ref";
    const groups=[...new Set(rows.map(r=>r.group))].map(g=>rows.filter(r=>r.group===g));
    const demoSets=chunkEven(priorRefSamples.map((_,i)=>i),SET_MAX.drill);
    const logs=[...S.log,...S.drillLog];
    const refSessions=new Set(logs.filter(l=>l.subj==="L" && l.sid &&
      (scoped(l) || !l.module&&l.err==="指代没理清")).map(l=>l.sid));
    function formalPartial(p,i){
      if(!p.queue?.length || !p.queue.every(t=>t.dk==="ref" && rows[t.di] &&
        (t.id===rows[t.di].id || t.id==="D"+t.di)))return false;
      if(i!==undefined){
        const shape=ix=>ix?.length===p.queue.length && p.queue.every((t,k)=>t.di===ix[k]);
        if(!shape(groups[i]?.map(r=>indices.get(r.id))))return false;
        if(!shape(demoSets[i]))return true;
      }
      return p.queue.every(t=>t.id===rows[t.di].id || t.di>=priorRefSamples.length) ||
        p.res?.length && p.res.every(l=>fromBank(l)==="formal");
    }
    for(const [key,p] of Object.entries(S.part)){
      if(!/^L:ref:\d+$/.test(key) || formalPartial(p,Number(key.split(":")[2])))continue;
      history.part[key]=p;delete S.part[key];
    }
    if(S.saved?.subj==="L" && S.saved.queue?.some(t=>t.dk==="ref") &&
       S.saved.queue.every(t=>t.dk==="ref") && !formalPartial(S.saved)){
      history.saved=S.saved;S.saved=null;
    }
    for(let i=0;i<demoSets.length;i++){
      const key="L:ref:"+i, old=S.sets[key], group=groups[i];
      if(!old)continue;
      const partSid=new Set(((S.part[key]||history.part[key])?.res||[]).map(l=>l.sid));
      const sessions=new Map();
      for(const l of logs.filter(scoped)){
        if(!l.first || !l.sid || partSid.has(l.sid))continue;
        if(!sessions.has(l.sid))sessions.set(l.sid,[]);
        sessions.get(l.sid).push(l);
      }
      const runs=[];
      for(const ls of sessions.values()){
        const bank=fromBank(ls[0]);
        const expected=bank==="demo"?demoSets[i]:bank==="formal"?group?.map(r=>indices.get(r.id)):null;
        if(expected?.length===ls.length && ls.every((l,k)=>fromBank(l)===bank && refIndex(l)===expected[k])){
          runs.push({bank,score:Math.round(100*ls.filter(l=>l.ok).length/ls.length),day:ls.at(-1).day});
        }
      }
      const trusted=runs.length===old.n && runs.length>0 && runs.at(-1).score===old.last &&
        Math.max(...runs.map(r=>r.score))===old.best;
      const official=runs.filter(r=>r.bank==="formal");
      if(trusted && official.length===runs.length)continue;
      history.sets[key]=old;
      if(trusted && official.length){
        S.sets[key]={done:true,n:official.length,best:Math.max(...official.map(r=>r.score)),
          last:official.at(-1).score,day:official.at(-1).day};
      }else delete S.sets[key];
    }
    for(const field of ["log","drillLog"]){
      S[field]=S[field].flatMap(l=>{
        if(!scoped(l) && !(l.subj==="L" && !l.module &&
           (l.err==="指代没理清" || l.mode==="drill" && refSessions.has(l.sid))))return [l];
        if(fromBank(l)==="formal")return [{...currentLog(l),module:"ref"}];
        history[field].push(l);return [];
      });
    }
    S.previousRefSamples=history;S.refWorkbookEdition=1;save();
  }
  const baseRefQueue=setQueue;
  setQueue=function(s,spec){
    const result=baseRefQueue(s,spec);
    if(s==="L" && spec.drill==="ref")for(const t of result.queue)t.id=rows[t.di].id;
    return result;
  };
  const baseRefRecord=record;
  record=function(t,res){
    if(SES?.subj==="L" && t.dk==="ref"){
      if(!SES.setRef)SES.challengeModule="ref";
      return baseRefRecord({...t,id:rows[t.di].id},res);
    }
    return baseRefRecord(t,res);
  };
}else{
  const view=moduleView,current=curMod,drill=startDrill;
  moduleView=(s,mid,...rest)=>s==="L" && mid==="ref"
    ?'<section class="zone"><h1>指代并列</h1><p>正式题库暂不可用。</p><a href="#listening">返回听力</a></section>'
    :view(s,mid,...rest);
  curMod=()=>location.hash==="#m-L-ref"?null:current();
  startDrill=k=>k==="ref"?toast("正式题库暂不可用。"):drill(k);
}

function openSceneSpelling(moduleId, setIndex) {
  const module=modOf("L",moduleId), set=module?.sets()[setIndex];
  const words=challengeWords("L",module,set);
  if(!words.length || SES)return;
  SES=newSes("L","challenge",`拼写挑战 · ${module.name} · Set ${setIndex+1}`);
  SES.challengeModule=moduleId;
  SES.queue=shuffle(words).map(id=>({kind:"drill",dk:"spchal",st:3,v:"free",id,att:1}));
  openSession();
  advance();
}
document.addEventListener("click",event=>{
  const button=event.target.closest("[data-scene-challenge]");
  if(button)openSceneSpelling(button.dataset.sceneChallenge,Number(button.dataset.setIndex));
});

const previousSpellingHTML=drillHTML;
drillHTML=function(t){
  if(t.dk!=="spchal")return previousSpellingHTML(t);
  return `<div class="s-title">拼写挑战</div><p class="small">听读音，把 ${SES.queue.length} 个词逐个写出来，按 Enter 提交并继续。</p><div class="bigcard">
    <div class="schead"><b class="scpos">${SES.pos+1} / ${SES.queue.length}</b><div class="scbar"><i></i></div></div>
    <div class="scstat"><div><b data-filled></b><span>已填</span></div><div><b data-correct></b><span>拼对</span></div><div><b data-rate></b><span>正确率</span></div></div>
    <div class="row" style="justify-content:center">${mainPlay("重听本词",true)}</div>
    ${sceneMeaningHint(item("L",t.id))||homoHint(item("L",t.id))}
    <label class="scbox"><input class="scin" ${IN} aria-label="拼写" lang="en" enterkeyhint="go"><span class="scslots" aria-hidden="true"></span></label>
    <div class="scans" role="status"></div><div class="scactions"><button class="btn primary" type="button" data-spelling-next>提交</button></div></div>`;
};

// Allocate continuous typing to the displayed word slots. Keep any extra letters
// so a typo at the end cannot accidentally be graded as a correct answer.
function spellingGroups(value,parts){
  const text=value.trim().split(/\s+/);
  if(text.length>1 || parts.length===1)return text;
  let rest=text[0];
  return parts.map((part,i)=>{
    const next=i===parts.length-1?rest:rest.slice(0,part.length);
    rest=rest.slice(next.length);
    return next;
  });
}
const previousSpellingBind=bindTask.drill;
bindTask.drill=function(t){
  if(heldReviewedDrill(t)){KB.keys={};KB.enter=advance;setKeys("");return;}
  if(t.dk!=="spchal")return previousSpellingBind(t);
  const word=item("L",t.id), input=$("#sBody .scin"), box=input.parentElement;
  const button=$("#sBody [data-spelling-next]"), result=$("#sBody .scans");
  let checked=false;
  function draw(animateInput=false){
    const canonical=word.w.split(/\s+/);
    const entered=spellingGroups(input.value,canonical);
    const submission=entered.filter(Boolean).join(" ");
    const target=(checked&&[word.w,...(word.acc||[])].find(a=>strictContextMatch(a,submission)||strictContextMatch(a,input.value)))||word.w;
    const expected=target.split(/\s+/), groups=spellingGroups(input.value,expected);
    const activeGroup=expected.findIndex((part,i)=>(groups[i]||"").length<part.length);
    let letterIndex=0;
    const lastTyped=groups.findLastIndex(part=>part.length);
    $("#sBody .scslots").innerHTML=Array.from({length:Math.max(expected.length,groups.length)},(_,g)=>{
      const typed=groups[g]||"",part=expected[g]||"";
      const letters=Array.from({length:Math.max(typed.length,part.length)},(_,i)=>{
        const ch=typed[i]||"";
        const state=checked?(ch?(ch.toLowerCase()===part[i]?.toLowerCase()?"ok":"bad"):"miss"):
          ch?"fill":i===typed.length&&g===activeGroup?"cur":"";
        const pop=animateInput&&g===lastTyped&&i===typed.length-1;
        return `<span class="scl ${state}${pop?" pop":""}" style="--i:${letterIndex++}">${esc(ch)}</span>`;
      }).join("");
      return `<span class="scword">${letters}</span>`;
    }).join("");
    return submission;
  }
  function stats(){
    const filled=SES.res.length,correct=SES.res.filter(r=>r.ok).length;
    $("#sBody [data-filled]").textContent=filled;$("#sBody [data-correct]").textContent=correct;
    $("#sBody [data-rate]").textContent=(filled?Math.round(100*correct/filled):0)+"%";
    $("#sBody .scbar i").style.width=100*filled/SES.queue.length+"%";
  }
  function submit(){
    if(checked){advance();return;}
    if(!input.value.trim()){result.textContent="请先输入拼写";input.focus();return;}
    const resp=draw(),ok=sceneSpellingMatches(word,input.value)||sceneSpellingMatches(word,resp);
    if(!ok&&homoCatch(word,input.value,result)){input.select();return;}
    checked=true;input.readOnly=true;
    record({...t,kind:"practice"},{ok,resp,err:ok?null:"拼写错误"});
    box.classList.add(ok?"ok":"bad");
    if(ok&&typeof rewardAt==="function")rewardAt(box,SES.combo);
    result.innerHTML=(ok?"拼对了":`正确拼写 · <b>${esc(word.w)}</b>`)+posZh(word);
    button.hidden=true;
    draw();stats();
  }
  input.oninput=e=>{result.textContent="";draw(e.inputType?.startsWith("insert"));};
  button.onclick=submit;KB.enter=submit;SES.submitCurrent=()=>{if(input.value.trim())submit();};
  wireAudio(word.w,.9);
  setKeys(`${K("Enter")} 提交 / 继续 · ${K("Shift","空格")} 重播`);
  draw();stats();input.focus();
};
const previousSpellingSummary=renderSummary;
renderSummary=function(){
  if(SES.mode!=="challenge")return previousSpellingSummary.apply(this,arguments);
  const score=SES.res.filter(r=>r.ok).length;
  const rows=SES.res.map((r,i)=>`<div class="sctr ${r.ok?"ok":"bad"}"><span class="scn">${i+1}</span>
    <b>${esc(item("L",r.item).w)}</b>${r.ok?'<span class="scok">✓</span>':`<s class="scyou">${esc(r.resp)}</s>`}</div>`).join("");
  $("#sBody").innerHTML=`<div class="stage"><div class="s-title">拼写挑战完成</div><div class="bigcard"><h2>${score} / ${SES.res.length} 拼对</h2>
    <div class="sctbl">${rows}</div><div class="scactions"><button class="btn primary" data-challenge-done>返回场景词汇</button></div></div></div>`;
  $("#sBody [data-challenge-done]").onclick=closeSession;KB={enter:closeSession};setKeys(`${K("Enter")} 返回`);
};

/* 每轮的练习顺序打乱：同一个词仍按原来的先后步骤，不同词的题交错出现，同一个词不连着出 */
(function(){
  const base=setQueue;
  function mix(tasks){
    const byWord=new Map();tasks.forEach(t=>{if(!byWord.has(t.id))byWord.set(t.id,[]);byWord.get(t.id).push(t);});
    const out=[];let last=null;
    while(out.length<tasks.length){
      const left=[...byWord.entries()].filter(([,q])=>q.length);
      let pool=left.filter(([id])=>id!==last);if(!pool.length)pool=left;
      const mustPick=pool.find(([,q])=>q.length>(tasks.length-out.length)/2);
      if(mustPick)pool=[mustPick];
      const total=pool.reduce((a,[,q])=>a+q.length,0);let r=Math.random()*total,pick=pool[0];
      for(const e of pool){r-=e[1].length;if(r<0){pick=e;break;}}
      out.push(pick[1].shift());last=pick[0];
    }
    return out;
  }
  setQueue=function(s,spec){
    const res=base.apply(this,arguments);
    if(!res||!Array.isArray(res.queue)||spec.kind!=="path"||spec.path==="Lsc"||spec.path==="Rtopic")return res;
    const out=[];let seg=[];
    const flush=()=>{const single=seg.every(t=>t.kind==="practice"&&!t.grp&&t.id);out.push(...(single&&seg.length>2?mix(seg):seg));seg=[];};
    for(const t of res.queue){if(t.kind==="deck"){flush();out.push(t);}else seg.push(t);}
    flush();res.queue=out;return res;
  };
})();
