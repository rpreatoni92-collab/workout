import { ExerciseLibrary } from './exercises.js';

/** Recorded measurements only. No synthetic points, inferred loads or diagnoses. */
const DAY = 86400000;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const mean = values => values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
const copy = value => value == null ? value : JSON.parse(JSON.stringify(value));
const round = value => finite(value) ? Number(value.toFixed(4)) : null;
const same = (a,b) => finite(a) && finite(b) && Math.abs(a-b)<1e-8;
const realSessions = state => (state.sessions||[]).filter(session=>['complete','partial'].includes(session.status)&&!ExerciseLibrary.isLegacyDemoSession(session));

function fromRange(range,asOf) {
  const date = new Date(asOf);
  if (!Number.isFinite(date.getTime())) return Infinity;
  const months = { '1m':1, month:1, '3m':3, '6m':6, '12m':12, '1y':12, year:12 }[range];
  if (!months) return -Infinity;
  const day = date.getUTCDate();
  date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth()-months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,lastDay));
  return date.getTime();
}

function protocolFor(actual,mode) {
  const reps = actual.map(row=>row.reps);
  const uniform = reps.length>0&&reps.every(value=>finite(value)&&value===reps[0]);
  return {id:`${mode}_${reps.length}_${reps.join('_')}`,label:uniform?`${reps.length}×${reps[0]}${mode==='time'?' s':''}`:`${reps.length} serie · ${reps.join(' / ')}${mode==='time'?' s':''}`};
}

function pointFor(event) {
  const actual = event.actual.filter(row=>row.done&&finite(row.reps));
  const protocol = protocolFor(actual,event.mode);
  const loads = actual.map(row=>row.load);
  const load = ['weight','assist'].includes(event.mode)&&loads.length&&loads.every(value=>finite(value)&&same(value,loads[0]))?loads[0]:null;
  const rpe = actual.length&&actual.every(row=>finite(row.rpe))?mean(actual.map(row=>row.rpe)):null;
  const legacyRir = actual.length&&actual.every(row=>!finite(row.rpe)&&finite(row.rir))?mean(actual.map(row=>row.rir)):null;
  const complete = event.status==='complete'&&actual.length===event.plannedSets&&event.exercise.actual?.length===event.plannedSets&&!event.exercise.skipped;
  return {date:event.date,sessionId:event.sessionId,planId:event.planId,planName:event.planName,dayName:event.dayName,
    protocol:protocol.id,protocolLabel:protocol.label,load,loads,mixedLoads:event.mixedLoads,sets:actual.length,
    reps:actual.map(row=>row.reps),totalReps:actual.reduce((sum,row)=>sum+row.reps,0),rpe:round(rpe),legacyRir:round(legacyRir),
    volumeKg:event.mode==='weight'&&actual.length&&actual.every(row=>finite(row.load))?round(actual.reduce((sum,row)=>sum+row.load*row.reps,0)):null,
    volumeLabel:event.unit==='kg-each'?'kg per manubrio × ripetizioni':'kg × ripetizioni',unit:event.unit,mode:event.mode,
    complete,partial:!complete,pain:event.pain,technique:event.technique,actual:copy(actual),
    planned:{sets:event.exercise.sets,min:event.exercise.min,max:event.exercise.max,rest:event.exercise.rest}};
}

export function exerciseProgress(state,reference,{range='all',protocol=null,asOf=new Date().toISOString()}={}) {
  const entry = ExerciseLibrary.findEntry(state,reference), now=Date.parse(asOf);
  const events=ExerciseLibrary.timeline(state,reference).filter(event=>event.completedSets>0&&Number.isFinite(Date.parse(event.date))&&Date.parse(event.date)<=now);
  const all=events.map(pointFor).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  const latest=all.at(-1)||null;
  const lookup=new Map();
  for (const point of all) {
    if (!lookup.has(point.protocol)) lookup.set(point.protocol,{id:point.protocol,label:point.protocolLabel,count:0,latestDate:point.date});
    const item=lookup.get(point.protocol); item.count++; item.latestDate=point.date;
  }
  const protocols=[...lookup.values()].sort((a,b)=>Date.parse(b.latestDate)-Date.parse(a.latestDate));
  const selected=protocol&&lookup.has(protocol)?protocol:[...all].reverse().find(point=>point.complete)?.protocol||latest?.protocol||null;
  const points=all.filter(point=>point.protocol===selected&&Date.parse(point.date)>=fromRange(range,asOf));
  const completed=points.filter(point=>point.complete);
  const current=completed.at(-1)||null;
  const quality=completed.filter(point=>!point.pain&&point.technique==='ok'&&finite(point.load));
  const first=quality[0]||null, last=quality.at(-1)||null;
  const days=first&&last?(Date.parse(last.date)-Date.parse(first.date))/DAY:0;
  const weeklyGain=first&&last&&days>=7?round((last.load-first.load)/(days/7)):null;
  const unique=[];const seen=new Set();
  for (const point of [...points].reverse()) if (!seen.has(point.sessionId)) { seen.add(point.sessionId);unique.push(point); }
  const recent=unique.slice(0,6).reverse();
  const plateau={detected:false,message:'Servono almeno 4 sedute confrontabili distribuite su 3 settimane.',sessionCount:recent.length,days:0,exerciseId:entry?.id||null};
  if (recent.length>=4) {
    plateau.days=(Date.parse(recent.at(-1).date)-Date.parse(recent[0].date))/DAY;
    const valid=recent.every(point=>point.complete&&!point.pain&&point.technique==='ok'&&finite(point.load));
    const recentEnough=now-Date.parse(recent.at(-1).date)<=28*DAY;
    const firstHalf=recent.slice(0,Math.floor(recent.length/2)),secondHalf=recent.slice(Math.floor(recent.length/2));
    const improvedLoad=entry?.mode==='assist'?Math.min(...secondHalf.map(point=>point.load))<Math.min(...firstHalf.map(point=>point.load)):Math.max(...secondHalf.map(point=>point.load))>Math.max(...firstHalf.map(point=>point.load));
    const improvedReps=Math.max(...secondHalf.map(point=>point.totalReps))>Math.max(...firstHalf.map(point=>point.totalReps));
    // Compare the same reported scale; never mix a converted legacy RIR into an RPE graph.
    const sameEffortScale=recent.every(point=>finite(point.rpe))?'rpe':recent.every(point=>finite(point.legacyRir))?'legacyRir':null;
    const before=sameEffortScale?mean(firstHalf.map(point=>point[sameEffortScale])):null;
    const after=sameEffortScale?mean(secondHalf.map(point=>point[sameEffortScale])):null;
    const easier=sameEffortScale==='rpe'?after<before-.49:sameEffortScale==='legacyRir'?after>before+.49:false;
    plateau.detected=valid&&recentEnough&&plateau.days>=21&&!improvedLoad&&!improvedReps&&!easier&&Boolean(sameEffortScale);
    plateau.message=plateau.detected?'Carico, ripetizioni e sforzo registrato non mostrano un miglioramento nel confronto. Puoi cambiare un esercizio, rivedere il volume o mantenere il lavoro: lo storico rimane.':!sameEffortScale?'Lo sforzo manca o usa scale diverse: non segnaliamo uno stallo.':!recentEnough?'Riferimento lontano nel tempo: prima riprendi e aggiorna le registrazioni.':'Le registrazioni non soddisfano i criteri dello stallo; il mantenimento può essere coerente con il tuo obiettivo.';
  }
  const recordable=completed.filter(point=>!point.pain&&point.technique==='ok');
  const max=(field)=>{const values=recordable.filter(point=>finite(point[field]));return values.length?values.reduce((best,p)=>p[field]>best[field]?p:best):null;};
  return {entry,protocols,protocol:selected,points,current,latest,first,weeklyGain,gainStart:first?.date||null,gainEnd:last?.date||null,
    gainDays:round(days),plateau,records:{maxLoad:max('load'),maxVolume:max('volumeKg'),maxReps:max('totalReps')},
    stale:latest?now-Date.parse(latest.date)>28*DAY:false,range,asOf,
    comparisonNote:'I confronti separano variante, unità e sequenza delle ripetizioni. I dati parziali restano visibili e non definiscono il livello completato.'};
}

export function bodyTrend(state,{range='all',asOf=new Date().toISOString()}={}) {
  const now=Date.parse(asOf),dayString=new Date(Number.isFinite(now)?now:0).toISOString().slice(0,10);
  const daily=new Map();
  for (const item of state.body||[]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date||'')||item.date>dayString) continue;
    // Last saved value for each measurement that day; untouched circumferences survive another weigh-in.
    const existing=daily.get(item.date)||{id:item.id,date:item.date};
    for (const [field,value] of Object.entries(item)) if (value!==null&&value!==undefined) existing[field]=copy(value);
    daily.set(item.date,existing);
  }
  const all=[...daily.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const weights=all.filter(item=>finite(item.weightKg));
  for (const point of all) {
    const time=Date.parse(point.date+'T00:00:00Z');
    const window=weights.filter(item=>{const t=Date.parse(item.date+'T00:00:00Z');return t<=time&&t>time-7*DAY;});
    point.average7d=round(mean(window.map(item=>item.weightKg)));
    point.average7dCount=window.length;
  }
  const lower=fromRange(range,asOf),points=all.filter(point=>Date.parse(point.date+'T23:59:59Z')>=lower);
  const visibleWeights=points.filter(point=>finite(point.weightKg));
  const start=visibleWeights[0]||null,current=weights.at(-1)||null;
  const today=Date.parse(dayString+'T00:00:00Z');
  const week=weights.filter(point=>Date.parse(point.date+'T00:00:00Z')>today-7*DAY);
  return {points,current,start,changeKg:start&&current?round(current.weightKg-start.weightKg):null,
    weeklyAverage:round(mean(week.map(point=>point.weightKg))),weeklyAverageCount:week.length,range,asOf,
    note:'La media usa le misurazioni dei 7 giorni di calendario disponibili. Peso e circonferenze non misurano da soli massa muscolare o grasso.'};
}

export function muscleSummary(session) {
  const groups=new Map();
  const add=(id,field,count)=>{if(!groups.has(id))groups.set(id,{id,muscle:id,primarySets:0,secondarySets:0,totalSets:0});const row=groups.get(id);row[field]+=count;row.totalSets+=count;};
  for (const ex of session?.exercises||[]) {
    const count=(ex.actual||[]).filter(row=>row.done).length;
    if (!count) continue;
    const primary=[...new Set(ex.primaryMuscles||[])],secondary=[...new Set(ex.secondaryMuscles||[])].filter(id=>!primary.includes(id));
    if (!primary.length) add('unassigned','primarySets',count);
    primary.forEach(id=>add(id,'primarySets',count)); secondary.forEach(id=>add(id,'secondarySets',count));
  }
  return [...groups.values()].sort((a,b)=>b.primarySets-a.primarySets||b.secondarySets-a.secondarySets||a.id.localeCompare(b.id));
}

export function estimateCalories(weightKg,durationSeconds) {
  if (!finite(weightKg)||weightKg<20||weightKg>500||!finite(durationSeconds)||durationSeconds<=0||durationSeconds>86400) return null;
  // Two published activity categories, not an individualized confidence interval.
  const hours=durationSeconds/3600;
  return {low:Math.round(3.5*weightKg*hours),high:Math.round(6*weightKg*hours),weightKg,durationSeconds,
    metLow:3.5,metHigh:6,kind:'gross-scenarios',source:'https://pacompendium.com/conditioning-exercise/',
    note:'Scenari indicativi lordi a 3,5 e 6 MET, non una misura né un intervallo di confidenza. Le pause incluse nel cronometro possono sovrastimare il lavoro effettivo; non usare il dato per compensare calorie alimentari.'};
}

export function coachInsights(state,{asOf=new Date().toISOString()}={}) {
  const now=Date.parse(asOf),result=[];
  if (!Number.isFinite(now)) return result;
  const sessions=realSessions(state).filter(session=>{const t=Date.parse(session.endedAt);return Number.isFinite(t)&&t<=now;}).sort((a,b)=>Date.parse(b.endedAt)-Date.parse(a.endedAt));
  const recent=sessions.filter(session=>now-Date.parse(session.endedAt)<=28*DAY);
  if (!sessions.length) return [{id:'first-session',type:'start',title:'Il tuo riferimento parte dalla prima seduta',message:'Registra i risultati reali: progressi e consigli useranno il tuo storico.'}];
  const pause=Math.floor((now-Date.parse(sessions[0].endedAt))/DAY);
  if (pause>14) result.push({id:'return',type:'return',title:`Sono passati ${pause} giorni`,message:'Riprendi dai riferimenti salvati e valuta le prime serie. Gli aumenti restano una tua scelta.'});
  const lastWeek=recent.filter(session=>now-Date.parse(session.endedAt)<=7*DAY);
  result.push({id:'consistency',type:'consistency',title:`${lastWeek.length} ${lastWeek.length===1?'seduta':'sedute'} negli ultimi 7 giorni`,message:state.profile?.preferences?.frequency?`Frequenza desiderata: ${state.profile.preferences.frequency} a settimana. Il conteggio descrive la continuità, non la qualità delle sedute.`:'Il calendario usa le sedute registrate, comprese quelle parziali.'});
  const totals=new Map();
  for (const session of recent) for(const row of muscleSummary(session)) totals.set(row.id,(totals.get(row.id)||0)+row.primarySets);
  for(const muscle of state.profile?.preferences?.priorities||[]) if(recent.length>=3&&!totals.get(muscle)) result.push({id:`priority-${muscle}`,type:'priority',muscle,title:'Una priorità è rimasta fuori',message:'Nelle ultime 4 settimane non risultano serie principali per questo gruppo. Controlla anche gli esercizi personali senza gruppo assegnato.'});
  const upper=['chest','back','shoulders','biceps','triceps'].reduce((sum,id)=>sum+(totals.get(id)||0),0);
  const lower=['quadriceps','hamstrings','glutes','calves','posterior'].reduce((sum,id)=>sum+(totals.get(id)||0),0);
  if(recent.length>=4&&((upper>=20&&lower===0)||(lower>=20&&upper===0))) result.push({id:'balance',type:'balance',title:'Controlla la copertura dei gruppi',message:upper>lower?'Le serie classificate recenti riguardano soprattutto la parte alta. Se non è una scelta intenzionale, valuta una seduta per le gambe.':'Le serie classificate recenti riguardano soprattutto la parte bassa. Se non è una scelta intenzionale, valuta una seduta per la parte alta.'});
  for(const entry of state.exercises||[]) {
    const progress=exerciseProgress(state,entry.id,{range:'3m',asOf});
    if(progress.plateau.detected&&state.profile?.preferences?.goal!=='maintenance') result.push({id:`plateau-${entry.id}`,type:'plateau',exerciseId:entry.id,title:`${entry.name}: controlla lo stallo`,message:progress.plateau.message});
    const points=progress.points.filter(point=>point.complete&&!point.pain&&finite(point.load));
    const a=points.at(-2),b=points.at(-1);
    if(a&&b&&a.load>0&&b.load>a.load*1.1&&now-Date.parse(b.date)<14*DAY) result.push({id:`jump-${entry.id}`,type:'load-change',exerciseId:entry.id,title:`${entry.name}: variazione ampia`,message:'Il carico è aumentato oltre il 10% tra due sedute confrontabili. Verifica che unità, macchina e registrazione siano corrette; la soglia è un controllo del dato.'});
    const last=points.slice(-3);
    if(last.length===3&&last.every(point=>finite(point.rpe))&&same(last[0].load,last[1].load)&&same(last[1].load,last[2].load)&&last[2].rpe-last[0].rpe>=1.5&&now-Date.parse(last[2].date)<14*DAY) result.push({id:`effort-${entry.id}`,type:'effort',exerciseId:entry.id,title:`${entry.name}: sforzo in aumento`,message:'A parità di carico e ripetizioni hai riportato un RPE più alto. Valuta recupero e qualità della seduta: il dato non identifica da solo la causa.'});
  }
  return result.slice(0,12);
}

export const Analytics={exerciseProgress,bodyTrend,muscleSummary,estimateCalories,coachInsights};
export default Analytics;
