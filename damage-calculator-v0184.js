'use strict';
// DOM-independent orchestration of existing move and multi-hit calculations.
(()=>{
 const DamageEngine=window.ChlohaDamageEngine;
 function helmetRecoil(input) {
  if(input.defItem!=='rockyhelmet'||['longReach','magicGuard'].includes(input.attAbility))return 0;
  const contact=input.moveId==='gw0169_s020'?input.category==='physical':
   window.ChlohaMoveMechanicsData.TOUGH_CLAWS_CONTACT_MOVES.has(input.moveId);
  return contact?Math.max(1,Math.floor(input.attMaxHp/6)):0;
 }
 function inputAfterHits(input,index,firstHitRolls) {
   // An immune first hit never consumes the target item or triggers damage effects.
   if (!index || firstHitRolls.every(damage=>damage===0)) return input;
   let next = DamageEngine.afterFirstHit(input);
   const recoil=helmetRecoil(input);
   if(recoil)next={...next,attCurrentHp:Math.max(1,input.attCurrentHp-index*recoil)};
   if (input.defAbility !== 'waterCompaction' || input.moveType !== 'みず' ||
       input.category !== 'physical' || input.attAbility === 'normalize') return next;
   return {...next,defenseStage:Math.min(6,input.defenseStage+2*index)};
 }
// Calculate survival separately from the displayed damage before held-item effects.
// State keys retain remaining HP and whether the one-use item is available.
function itemKoChance(input, rollsAt, hitCounts, accuracy = 1, checkEveryHit = false) {
 const item = input.defItem;
 if (!['focussash','focusband','oranberry','sitrusberry'].includes(item) || !input.currentHp) return null;
 let chance = 0;
 for (const [count, weight] of Object.entries(hitCounts)) {
  let states = new Map([[2 * input.currentHp + 1, weight]]);
  for (let index = 0; index < Number(count); index++) {
   const next = new Map();
   const rolls = rollsAt(index);
   const hitChance = index === 0 || checkEveryHit ? accuracy : 1;
   const add = (hp, available, p) => {
    const key = 2 * hp + Number(available);
    next.set(key, (next.get(key) || 0) + p);
   };
   for (const [key, mass] of states) {
    const hp = Math.floor(key / 2);
    const available = Boolean(key % 2);
    const p = mass * hitChance / rolls.length;
    for (const damage of rolls) {
     const remaining = hp - damage;
     if (remaining <= 0) {
      if (item === 'focussash' && available && hp === input.hp) add(1, false, p);
      else if (item === 'focusband') {add(1, true, p * 0.1); chance += p * 0.9;}
      else chance += p;
     } else if (available && damage > 0 && 2 * remaining <= input.hp && ['oranberry','sitrusberry'].includes(item)) {
      const heal = item === 'oranberry' ? 10 : Math.max(1, Math.floor(input.hp / 4));
      add(Math.min(input.hp, remaining + heal), false, p);
     } else add(remaining, available, p);
    }
   }
   states = next;
  }
 }
 return Math.min(1, Math.max(0, chance));
}
 function calculateMove(a,options={}){
let r, survival=null;
 const recoil=helmetRecoil(a);
 const maxHits=recoil?Math.ceil(a.attCurrentHp/recoil):Infinity;
 if(a.moveMechanic==='shellSideArm'){
  const stats=options.shellSideArmStats;
  if(!stats)throw Error('シェルアームズはポケモンDBの能力値設定で計算してください');
  for(const pair of [stats.physical,stats.special])if(!pair||!['attack','defense'].every(k=>Number.isSafeInteger(pair[k])&&pair[k]>=1&&pair[k]<=9999))throw Error('シェルアームズの能力値が不正です');
  const ranked=(value,rank)=>Math.max(1,Math.floor(value*(rank>=0?(2+rank)/2:2/(2-rank))));
  // Each category owns its actual stats and stages. Old API callers may omit
  // category-specific stages; retain the original shared-stage contract then.
  const stages=pair=>{
   const attackStage=pair.attackStage??a.attackStage,defenseStage=pair.defenseStage??a.defenseStage;
   if(![attackStage,defenseStage].every(v=>Number.isInteger(v)&&v>=-6&&v<=6))throw Error('シェルアームズの能力ランクが不正です');
   return {attackStage,defenseStage};
  };
  const physical=stages(stats.physical),special=stages(stats.special);
  let physicalStage=physical.attackStage;
  if(a.defAbility==='intimidate'&&!['clearBody','whiteSmoke','hyperCutter','fullMetalBody','innerFocus','oblivious','ownTempo','scrappy'].includes(a.attAbility))physicalStage=Math.max(-6,physicalStage-1);
  if(a.attAbility==='thermalExchange'&&a.thermalExchangeActivated)physicalStage=Math.min(6,physicalStage+1);
  if(a.attAbility==='angerPoint'&&a.angerPointActivated)physicalStage=6;
  // Category is chosen from ranked Atk/Def vs SpA/SpD before critical,
  // ability, item, screen and other damage modifiers (pinned reference util).
  const physicalChosen=ranked(stats.physical.attack,physicalStage)*ranked(stats.special.defense,special.defenseStage)>ranked(stats.special.attack,special.attackStage)*ranked(stats.physical.defense,physical.defenseStage);
  const chosen=physicalChosen?stats.physical:stats.special;
  r=DamageEngine.calculate({...a,attack:chosen.attack,defense:chosen.defense,...(physicalChosen?physical:special),category:physicalChosen?'physical':'special',moveMechanic:'none'});
  r.trace.unshift('シェルアームズ: 物理・特殊の能力比を比較し、'+(physicalChosen?'物理':'特殊')+'方式を採用（同値は特殊）。');
 }else if(a.moveMechanic==='dualWingbeat'&&maxHits===1){
  r=DamageEngine.calculate({...a,moveMechanic:'none'});
 }else r=DamageEngine.calculate(a);const multiName=options.multiHitMove||null;
const specialName=options.specialMultiHitMove||null;
if(a.moveMechanic==='beatUpManual'){
 if(a.balanceVersion!=='2026-12-02'&&a.defAbility==='multiscale')throw Error('ふくろだたきとマルチスケイルのヒット別処理は未対応です');
 const raw=(options.beatUpStats??'').trim();
 if(!/^\d{1,3}(\s*,\s*\d{1,3}){0,5}$/.test(raw))throw Error('ふくろだたきは参加1〜6匹の攻撃種族値をカンマ区切りで入力してください');
 const baseAttacks=raw.split(',').map(x=>Number(x.trim()));
 if(baseAttacks.some(n=>n<1||n>255))throw Error('攻撃種族値は1〜255の範囲で入力してください');
 const powers=baseAttacks.map(n=>5+Math.floor(n/10));
 const hitRolls=powers.map((power,index)=>DamageEngine.calculate({...(inputAfterHits(a,index,r.rolls)),power,moveMechanic:'none'}).rolls);
 const dist=window.ChlohaMultiHit.convolve(hitRolls,hitRolls.length);
 survival=itemKoChance(a,i=>hitRolls[i],{[hitRolls.length]:1});
 r={...r,rolls:[...dist.keys()],hitRolls,multiHitDistribution:dist,koProbability:a.currentHp===0?null:window.ChlohaMultiHit.koProbability(dist,a.currentHp)};
}
if(specialName){
 if(a.balanceVersion!=='2026-12-02'&&a.defAbility==='multiscale')throw Error('特殊連続技とマルチスケイルのヒット別処理は未対応です');

 const engine=window.ChlohaMultiHit,spec=engine.specialMoveSpec(specialName);
 let accuracyMod=a.attItem==='widelens'?4505:a.attItem==='zoomlens'&&a.targetActed?4915:4096;
 if(a.defItem==='brightpowder')accuracyMod=Math.floor((accuracyMod*3686+2048)/4096);
 const accuracy=Math.min(100,Math.floor((100*spec.accuracy*accuracyMod+2047)/4096))/100;
 const hitRolls=spec.powers.map((power,index)=>DamageEngine.calculate({...(inputAfterHits(a,index,r.rolls)),power}).rolls);
 const hitOptions={accuracy,maxHits,skillLink:a.attAbility==='skillLink',loadedDice:a.attItem==='loadedDice'};
 const plan=engine.specialHitPlan(specialName,hitOptions);
 const dist=engine.specialItemDistribution(specialName,i=>hitRolls[i],hitOptions);
 const koProbability=a.currentHp===0?null:engine.koProbability(dist,a.currentHp);
 survival=itemKoChance(a,i=>hitRolls[i],plan.counts,accuracy,plan.checkEveryHit);
 r={...r,rolls:[...dist.keys()],hitRolls,multiHitDistribution:dist,koProbability};
}
if(multiName&&a.moveMechanic!=='dualWingbeat'&&!(multiName==='ドラゴンアロー'&&(options.dragonDartsHits??'2')==='1')){
 if(a.balanceVersion!=='2026-12-02'&&a.defAbility==='multiscale')throw Error('連続技とマルチスケイルのヒット別処理は未対応です');
 const engine=window.ChlohaMultiHit,perHit=new Map([[0,r.rolls]]);
 function rollsAt(index) {
   if (!perHit.has(index)) {
     const input=inputAfterHits(a,index,r.rolls);
     perHit.set(index,input===a?r.rolls:DamageEngine.calculate(input).rolls);
   }
   return perHit.get(index);
 }
 const hitOptions={maxHits,skillLink:a.attAbility==='skillLink',loadedDice:a.attItem==='loadedDice'};
 survival=itemKoChance(a,rollsAt,engine.plannedHitDistribution(multiName,hitOptions));
 const dist=engine.totalDistribution(multiName,rollsAt,hitOptions);
 const totals=[...dist.keys()],koProbability=a.currentHp===0?null:engine.koProbability(dist,a.currentHp);
 r={...r,rolls:totals,hitRolls:r.rolls.slice(),multiHitDistribution:dist,koProbability};
}
 if(a.moveMechanic==='dualWingbeat'&&r.hitRolls){
  survival=itemKoChance(a,i=>i?DamageEngine.calculate({...inputAfterHits(a,1,r.hitRolls),moveMechanic:'none'}).rolls:r.hitRolls,{2:1});
 } else if(!r.multiHitDistribution) survival=itemKoChance(a,()=>r.rolls,{1:1});
 if(survival!==null)r.koProbability=survival;
 return r;
 }
 window.ChlohaDamageCalculator=Object.freeze({calculate:calculateMove,version:'0.184'});
})();

// HP at each event boundary is the resolved battle HP, after any prior event.
// This API does not roll damage or advance a turn when a move is selected.
(function (root) {
 'use strict';
 function integer(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw RangeError('Invalid HP event input');
  return value;
 }
 function fractionalHeal(damage, numerator, denominator) {
  integer(damage, 0, 99999);
  return Math.round(damage * numerator / denominator);
 }
 function resolve(input) {
  const max = integer(input.maxHp, 1, 9999);
  const before = integer(input.currentHp, 0, max);
  let delta = 0;
  switch (input.event) {
   case 'drain': {
    const [num, den] = input.fraction || [];
    if (!(num === 1 && den === 2 || num === 3 && den === 4)) throw RangeError('Unknown drain fraction');
    delta = fractionalHeal(input.actualHpLost, num, den);
    break;
   }
   case 'aquaRing':
   case 'ingrain': delta = Math.max(1, Math.floor(max / 16)); break;
   case 'strengthSap':
   case 'leechSeed': delta = integer(input.baseHeal, 0, 99999); break;
   case 'afterMove':
    if (input.item === 'shellbell' && !input.secondarySuppressed && !input.forceSwitch) {
     const lost = integer(input.totalDamageDealt, 0, 99999);
     if (lost) delta = Math.max(1, Math.floor(lost / 8));
    }
    break;
   case 'leftovers':
    if (input.item === 'leftovers') delta = Math.max(1, Math.floor(max / 16));
    break;
   case 'binding':
    if (input.sourcePresent && !input.indirectDamageImmune) {
     // The source's item is sampled when the target is trapped.
     delta = -Math.max(1, Math.floor(max / (input.bandAtStart ? 6 : 8)));
    }
    break;
   default: throw RangeError('Unknown HP event');
  }
  if (input.liquidOoze && ['drain','leechSeed','strengthSap'].includes(input.event)) {
   delta = input.indirectDamageImmune ? 0 : -delta;
  } else if (['drain','leechSeed','aquaRing','ingrain','strengthSap'].includes(input.event)) {
   if (input.item === 'bigroot') delta = Math.floor((delta * 5324 + 2047) / 4096);
  }
  if (delta > 0 && input.healBlocked) delta = 0;
  const after = before ? Math.max(0, Math.min(max, before + delta)) : 0;
  return {before, after, change: after - before, fainted: after === 0};
 }
 root.ChlohaHpEvents = Object.freeze({resolve});
})(globalThis);
