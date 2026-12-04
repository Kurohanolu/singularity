(()=>{
 'use strict';
 const C=globalThis.ChlohaFeedbackContract;
 function hpEvent(side){
  const panel=document.getElementById(side+'HpEvent');
  if(!panel||panel.hidden)return null;
  const field=name=>panel.querySelector('[data-event-field="'+name+'"]');
  const readNumber=(value,max)=>value!==''&&Number.isSafeInteger(Number(value))&&Number(value)>=0&&Number(value)<=max?Number(value):null;
  const hp=field('hp'),amount=field('amount'),forced=field('forced'),event=field('event');
  const result={};
  const visible=node=>node&&!node.closest('[hidden]');
  if(visible(hp)){
   result.hp=hp.validity.valid?readNumber(hp.value,9999):null;
   result.maxHp=readNumber(hp.max,9999);
  }
  if(visible(amount))result.amount=amount.validity.valid?readNumber(amount.value,99999):null;
  if(visible(forced))result.forced=forced.checked;
  if(visible(event))result.event=['none','aquaRing','ingrain','leechSeed','strengthSap'].includes(event.value)?event.value:null;
  const output=panel.querySelector('output');
  result.after=visible(output)&&output.textContent&&output.dataset.after!==undefined?readNumber(output.dataset.after,9999):null;
  return result;
 }
 function captureReport(){
  const extra={};
  for(const side of ['att','def']){
   const event=hpEvent(side);
   if(event)extra[side+'HpEvent']=event;
  }
  const status=document.getElementById('mdAttStatus')?.value;
  if(!['none','burn','paralysis','poison','sleep','freeze'].includes(status))throw Error('snapshot_unavailable');
  extra.attStatus=status;
  extra.conditionalPowerOverride=window.ChlohaUI.persistenceState().conditionalPowerOverride;
  if(typeof extra.conditionalPowerOverride!=='boolean')throw Error('snapshot_unavailable');
  const byId=id=>document.getElementById(id),selection={};
  for(const [key,id] of [['attacker','dbAttPokemon'],['defender','dbDefPokemon'],['move','dbMove']])if(byId(id)?.value)selection[key]=byId(id).value;
  const controls={};for(const id of C.controlIds){const node=byId(id);if(node)controls[id]=node.type==='checkbox'?node.checked:node.value;}
  let engineInput=null;try{if(typeof window.read==='function')engineInput=structuredClone(window.read());}catch{}
  const last=window.ChlohaLastCalculation;
  let result=null;
  if(last&&engineInput&&last.signature===JSON.stringify(engineInput)&&last.moveId===selection.move&&!byId('output')?.hidden){
   const r=last.r;
   result={minimumDamage:Math.min(...r.rolls),maximumDamage:Math.max(...r.rolls),koProbability:r.koProbability??null,baseDamage:r.base,attackStat:r.attack,defenseStat:r.defense,effectivePower:r.effectivePower};
  }
  if(engineInput){
   if(engineInput.balanceVersion!=='2026-12-02'||engineInput.fireBoost!==engineInput.flashFireActivated)throw Error('snapshot_unavailable');
   if(Object.hasOwn(engineInput,'attStatus')){
    if(engineInput.attStatus!==extra.attStatus||!['sleep','freeze'].includes(extra.attStatus))throw Error('snapshot_unavailable');
    delete engineInput.attStatus;
   }
   for(const key of ['consecutiveUses','targetActed','attSpecies','actedLast']){
    if(!Object.hasOwn(engineInput,key))continue;
    const value=engineInput[key];
    const valid=key==='consecutiveUses'?Number.isInteger(value)&&value>=1&&value<=6:
       key==='attSpecies'?['pikachu','other'].includes(value):typeof value==='boolean';
    if(!valid)throw Error('snapshot_unavailable');
    extra[key]=value;
    delete engineInput[key];
   }
   delete engineInput.balanceVersion;
   delete engineInput.fireBoost;
  }
  const snapshot={schemaVersion:1,appVersion:window.ChlohaFeedbackRelease.identify(document.title).wireVersion,engineVersion:window.ChlohaDamageEngine?.version||'',locale:window.ChlohaLocale?.get?.()||'ja',selection,controls,engineInput,result};
  if(!C.validateSnapshot(snapshot))throw Error('snapshot_unavailable');
  return {snapshot:JSON.parse(JSON.stringify(snapshot)),context:'[Singularity calculation context] '+JSON.stringify(extra)};
 }
 globalThis.ChlohaFeedbackSnapshot=Object.freeze({capture:()=>captureReport().snapshot,captureReport});
})();
