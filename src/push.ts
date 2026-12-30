import type {Data} from './model'
import {complete,entry,dateKey} from './model'
export const pushSupported = () => window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
async function api(path:string,token:string,body?:unknown){
 const r=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});if(!r.ok)throw new Error('Сервер уведомлений недоступен ('+r.status+')');return r.json()
}
export async function connect(token:string){
 if(!pushSupported())throw new Error('Нужны HTTPS, поддержка Web Push и установка на экран «Домой» на iPhone.')
 const permission=await Notification.requestPermission()
 if(permission!=='granted')throw new Error('Разрешение на уведомления не получено.')
 const {key}=await api('key',token)
 const reg=await navigator.serviceWorker.register('/sw.js')
 await navigator.serviceWorker.ready
 const normalized=key.replace(/-/g,'+').replace(/_/g,'/')
 const bytes=Uint8Array.from(atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,'=')),c=>c.charCodeAt(0))
 let sub=await reg.pushManager.getSubscription()
 const prev=sub?.options.applicationServerKey
 if(sub && prev && (prev.byteLength!==bytes.byteLength||new Uint8Array(prev).some((b,i)=>b!==bytes[i]))){await sub.unsubscribe();sub=null}
 sub=sub || await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes})
 await api('subscribe',token,{subscription:sub.toJSON()})
}
export async function sync(d:Data){
 if(!d.pushEnabled||!d.notificationToken)return
 const today=dateKey()
 await api('schedule',d.notificationToken,{timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,habits:d.habits.filter(h=>!h.archived&&h.time).map(h=>({id:h.id,name:h.name,time:h.time,days:h.days,created:h.created})),completed:d.habits.filter(h=>complete(h,entry(d,h,today))).map(h=>h.id),date:today})
}
export async function test(token:string){await api('test',token,{})}
export async function disconnect(token:string){
 await api('disconnect',token,{})
 const reg=await navigator.serviceWorker.getRegistration()
 await (await reg?.pushManager.getSubscription())?.unsubscribe()
}
