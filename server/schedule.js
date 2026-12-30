const dateRE=/^\d{4}-\d{2}-\d{2}$/
const timeRE=/^([01]\d|2[0-3]):[0-5]\d$/
export function validSchedule(x){
 if(!x||typeof x.timezone!=='string'||x.timezone.length>100||!dateRE.test(x.date)||!Array.isArray(x.completed)||x.completed.length>200||!x.completed.every(v=>typeof v==='string'&&v.length<100)||!Array.isArray(x.habits)||x.habits.length>100)return false
 try{new Intl.DateTimeFormat('en',{timeZone:x.timezone})}catch{return false}
 return x.habits.every(h=>h&&typeof h.id==='string'&&h.id.length<100&&typeof h.name==='string'&&h.name.trim().length>0&&h.name.length<=70&&timeRE.test(h.time)&&dateRE.test(h.created)&&Array.isArray(h.days)&&h.days.length<=7&&h.days.every(i=>Number.isInteger(i)&&i>=0&&i<7))
}
export function localParts(now,timezone){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'short'}).formatToParts(now).map(x=>[x.type,x.value]))
 return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute,day:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].indexOf(parts.weekday)}
}
export function dueReminders(record,now){
 const p=localParts(now,record.timezone)
 return (record.habits||[]).filter(h=>h.created<=p.date&&h.time===p.time&&h.days.includes(p.day)&&record.sent?.[h.id]!==p.date&&!(record.date===p.date&&record.completed?.includes(h.id))).map(h=>({...h,date:p.date}))
}
