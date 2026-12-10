// 02599 stays in the searchable teaching library, not in scored practice.
{
  const id="jj-L22200", word=item("L",id);
  if(!word?.sourceReferenceOnly)throw Error("Missing R2-S02 source decision");
  const omit=ids=>ids.filter(k=>k!==id);
  const modsBefore=buildMods;
  buildMods=function(){
    const all=modsBefore();
    for(const m of all.L.filter(m=>["basic","sound","spell","ctx"].includes(m.id))){
      const sets=m.sets;
      // Remove after ordering/chunking. Do not repartition following sets.
      m.sets=()=>sets().map(set=>set.ids?.includes(id)?{...set,ids:omit(set.ids)}:set);
    }
    return all;
  };
  MODS=null;
  const dueBefore=dueItems,newBefore=newItems,wrongBefore=wbActive;
  dueItems=s=>s==="L"?dueBefore(s).filter(x=>x.id!==id):dueBefore(s);
  newItems=s=>s==="L"?newBefore(s).filter(x=>x.id!==id):newBefore(s);
  wbActive=s=>s==="L"?wrongBefore(s).filter(x=>x.id!==id):wrongBefore(s);

  function clean(t){
    if(t.id===id)return null;
    if(t.kind!=="deck"||!t.ids?.includes(id))return t;
    const ids=omit(t.ids),i=omit(t.ids.slice(0,t.i||0)).length;
    return i<ids.length?{...t,ids,i,kn:omit(t.kn||[])}:null;
  }
  const openBefore=openSession;
  openSession=function(){
    const s=SES;
    if(s?.subj==="L" && (s.queue.some(t=>t.id===id||t.ids?.includes(id))||
        Object.hasOwn(s.st||{},id)||s.res.some(r=>r.item===id))){
      const old=s.queue, cleaned=old.map(clean), next=s.pos+1;
      // These are active-session copies. Keep the old checkpoint for audit and
      // leave completed sets, the original word progress and log entries alone.
      const part=s.setRef&&["L",s.setRef.mid,s.setRef.i].join(":");
      if((part&&S.part[part])||s.mode==="session"){
        const archive=S.source02599Checkpoints ||= {};
        const key=part||s.id;
        if(!archive[key])archive[key]=JSON.parse(JSON.stringify(part?S.part[part]:
          {queue:old,pos:next,res:s.res,st:s.st,draft:s.draft}));
      }
      s.queue=cleaned.filter(Boolean);
      s.pos=cleaned.slice(0,next).filter(Boolean).length-1;
      if(cleaned[next]!==old[next])s.draft="";
      s.res=s.res.filter(r=>r.item!==id);
      if(s.st){s.st={...s.st};delete s.st[id];}
      if(s.pos+1>=s.queue.length&&!s.res.some(r=>r.first&&r.kind!=="deck"&&r.kind!=="retry")){
        s.noScorableDrill=true;
        if(part)delete S.part[part];
      }
      save();
    }
    return openBefore();
  };
  const recordBefore=record,resultBefore=onResult;
  record=function(t,r){if(SES?.subj==="L"&&t.id===id)return;return recordBefore(t,r);};
  onResult=function(t,r){if(SES?.subj==="L"&&t.id===id)return;return resultBefore(t,r);};
}
