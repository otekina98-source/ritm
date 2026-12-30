export type Kind = 'check' | 'timer' | 'count'
export type Habit = { id:string; name:string; kind:Kind; time:string; days:number[]; goal:number; unit:string; distance:boolean; icon:string; created:string; archived?:boolean; archivedAt?:string }
export type Entry = { value:number; distance:number; sessions:number }
export type Active = { id:string; date:string; started:number|null; elapsed:number }
export type Data = { habits:Habit[]; days:Record<string,Record<string,Entry>>; active:Active|null; theme:'system'|'light'|'dark'; notificationToken:string; pushEnabled:boolean }
export const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
export const icons = ['walk','pill','water','book','moon','heart','leaf','spark','check']
export const dateKey = (date = new Date()) => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
export const atDate = (key:string) => new Date(key+'T12:00:00')
export function shift(key:string, delta:number) {const d=atDate(key);d.setDate(d.getDate()+delta);return dateKey(d)}
export const dayIndex = (key:string) => (atDate(key).getDay()+6)%7
export const enabled = (h:Habit,key:string) => (!h.archived || (!!h.archivedAt && key<h.archivedAt)) && h.created<=key && h.days.includes(dayIndex(key))
export const entry = (d:Data,h:Habit,key:string):Entry => d.days[key]?.[h.id] ?? {value:0,distance:0,sessions:0}
export function complete(h:Habit,e:Entry) {return e.value >= (h.kind==='timer'?h.goal*60:h.goal)}
export const duration = (s:number) => {const mins=Math.floor(s/60);return mins<60 ? mins+' мин' : Math.floor(mins/60)+' ч '+mins%60+' мин'}
export const clock = (s:number) => {s=Math.floor(s);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':')}
export const elapsed = (a:Active,now=Date.now()) => a.elapsed+(a.started===null?0:Math.max(0,now-a.started))
export function put(d:Data,id:string,key:string,e:Entry):Data {return {...d,days:{...d.days,[key]:{...d.days[key],[id]:e}}}}
export function stats(d:Data,keys:string[]) {
 let total=0,done=0,seconds=0,km=0,sessions=0
 const daily=keys.map(key=>{
  let dayDone=0,dayTotal=0,daySeconds=0
  for(const h of d.habits) {
   const e=entry(d,h,key)
   if(enabled(h,key)){dayTotal++;if(complete(h,e))dayDone++}
   if(h.kind==='timer'){daySeconds+=e.value;seconds+=e.value;km+=e.distance;sessions+=e.sessions}
  }
  total+=dayTotal;done+=dayDone
  return {key,done:dayDone,total:dayTotal,seconds:daySeconds}
 })
 return {done,total,seconds,km,sessions,daily}
}
export const empty:Data={habits:[],days:{},active:null,theme:'system',notificationToken:'',pushEnabled:false}
export function read():Data {
 try { const parsed=JSON.parse(localStorage.getItem('ritm-v1')||'null');if(parsed && Array.isArray(parsed.habits) && parsed.days && typeof parsed.days==='object')return {...empty,...parsed} }
 catch {}
 return {...empty}
}
export function save(d:Data){localStorage.setItem('ritm-v1',JSON.stringify(d))}
export const newId=()=> globalThis.crypto?.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('')
