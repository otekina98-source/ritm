import { DurableObject } from 'cloudflare:workers'
import { buildPushPayload } from '@block65/webcrypto-web-push'
import { dueReminders, validSchedule } from '../server/schedule.js'

const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
const fail = (status,error) => json({error},status)
const validToken = token => /^[A-Za-z0-9-]{32,120}$/.test(token)
const validId = id => typeof id==='string' && /^[A-Za-z0-9-]{1,95}$/.test(id)
const base64url = v => btoa(String.fromCharCode(...new Uint8Array(v))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'')
const hash = async token => base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))

function allowedEndpoint(value) {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
      (u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com'))
  } catch { return false }
}
function acceptedSubscription(s) {
  return s && typeof s.endpoint==='string' && s.endpoint.length<=2048 && allowedEndpoint(s.endpoint) &&
    typeof s.keys?.p256dh==='string' && /^[A-Za-z0-9_-]{80,100}$/.test(s.keys.p256dh) &&
    typeof s.keys?.auth==='string' && /^[A-Za-z0-9_-]{16,50}$/.test(s.keys.auth)
}
async function requestBody(req) {
  if (Number(req.headers.get('content-length') || 0)>80000) throw Error('size')
  const text=await req.text()
  if(text.length>80000)throw Error('size')
  return JSON.parse(text)
}

export default {
  async fetch(req,env) {
    const path=new URL(req.url).pathname
    if(!path.startsWith('/api/')) return env.ASSETS.fetch(req)
    if(req.headers.get('sec-fetch-site')==='cross-site')return fail(403,'Недопустимый источник')
    if(path==='/api/health')return json({ok:true,platform:'cloudflare-workers'})
    const token=(req.headers.get('authorization')||'').replace(/^Bearer /,'')
    if(!validToken(token))return fail(401,'Не подключено')
    // A device's unpredictable token selects its own isolated persistent object.
    // Neither the token nor its private key is put into the repository.
    const stub=env.DEVICES.get(env.DEVICES.idFromName(await hash(token)))
    return stub.fetch(req)
  }
}

export class DeviceReminders extends DurableObject {
  async keys() {
    // Serialization prevents two concurrent first requests generating different keys.
    return this.ctx.blockConcurrencyWhile(async()=>{
      let keys=await this.ctx.storage.get('vapid')
      if(!keys){
        const kp=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
        const jwk=await crypto.subtle.exportKey('jwk',kp.privateKey)
        keys={publicKey:base64url(await crypto.subtle.exportKey('raw',kp.publicKey)),privateKey:jwk.d}
        await this.ctx.storage.put('vapid',keys)
      }
      return keys
    })
  }
  async fetch(req) {
    const path=new URL(req.url).pathname
    if(path==='/api/key'&&req.method==='GET'){
      const keys=await this.keys()
      return json({key:keys.publicKey})
    }
    if(req.method!=='POST')return fail(405,'Метод не поддерживается')
    let body
    try {body=await requestBody(req)}catch{return fail(400,'Некорректный запрос')}
    let record=await this.ctx.storage.get('record')
    if(path==='/api/subscribe'){
      if(!acceptedSubscription(body?.subscription))return fail(400,'Некорректная подписка')
      const origin=new URL(req.url).origin
      const {endpoint,keys,expirationTime}=body.subscription
      record={...record,subscription:{endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth},expirationTime:expirationTime??null},subject:origin.startsWith('https:')?origin:'mailto:admin@example.com',timezone:record?.timezone||'UTC',habits:record?.habits||[],sent:record?.sent||{}}
      await this.ctx.storage.put('record',record)
      await this.reschedule(record)
      return json({ok:true})
    }
    if(path==='/api/disconnect'){
      await this.ctx.storage.delete('record')
      await this.ctx.storage.deleteAlarm()
      return json({ok:true})
    }
    if(!record)return fail(401,'Сначала подключите уведомления')
    if(path==='/api/schedule'){
      if(!validSchedule(body)||!body.habits.every(h=>validId(h.id))||!body.completed.every(validId))return fail(400,'Некорректное расписание')
      const {timezone,habits,completed,date}=body
      record={...record,timezone,habits:habits.map(({id,name,time,days,created})=>({id,name,time,days,created})),completed,date,sent:Object.fromEntries(Object.entries(record.sent||{}).filter(([id])=>habits.some(h=>h.id===id)))}
      await this.ctx.storage.put('record',record)
      await this.reschedule(record)
      return json({ok:true})
    }
    if(path==='/api/test'){
      if(Date.now()-(record.lastTest||0)<10000)return fail(429,'Подождите 10 секунд')
      await this.ctx.storage.put('record',{...record,lastTest:Date.now()})
      try{await this.send(record,{title:'Ритм',body:'Уведомления работают!',tag:'ritm-test'});return json({ok:true})}
      catch(e){if(e.status===404||e.status===410){await this.ctx.storage.delete('record');await this.ctx.storage.deleteAlarm()}return fail(502,'Не удалось доставить уведомление')}
    }
    return fail(404,'Не найдено')
  }
  async reschedule(record) {
    if(!record?.habits?.length){await this.ctx.storage.deleteAlarm();return}
    const existing=await this.ctx.storage.getAlarm()
    if(existing===null||existing<Date.now()-120000){
      const next=Math.floor(Date.now()/60000)*60000+60500
      await this.ctx.storage.put('nextCheck',next)
      await this.ctx.storage.setAlarm(next)
    }
  }
  async send(record,data){
    const keys=await this.keys()
    const payload=await buildPushPayload({data:JSON.stringify(data),options:{ttl:300}},record.subscription,{...keys,subject:record.subject})
    const response=await fetch(record.subscription.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(10000)})
    if(!response.ok){const e=new Error('Push status '+response.status);e.status=response.status;throw e}
  }
  async alarm(){
    let record=await this.ctx.storage.get('record')
    if(!record?.habits?.length)return
    const now=Date.now(),expected=await this.ctx.storage.get('nextCheck')
    const next=Math.floor(now/60000)*60000+60500
    // Store the next alarm before doing any external I/O.
    await this.ctx.storage.put('nextCheck',next)
    await this.ctx.storage.setAlarm(next)
    const moments=[new Date(now)]
    if(expected&&expected<now&&now-expected<300000)moments.push(new Date(expected))
    const due=[]
    for(const moment of moments){
      for(const h of dueReminders(record,moment)){
        if(due.some(x=>x.id===h.id&&x.date===h.date))continue
        due.push(h)
      }
    }
    // A persisted send marker prevents duplicated reminders if an alarm is retried.
    for(const h of due){record.sent={...record.sent,[h.id]:h.date}}
    if(due.length)await this.ctx.storage.put('record',record)
    for(const h of due){
      try{await this.send(record,{title:'Ритм',body:'Пора: '+h.name,tag:'ritm-'+h.id})}
      catch(e){
        if(e.status===404||e.status===410){
          const current=await this.ctx.storage.get('record')
          if(current?.subscription?.endpoint===record.subscription.endpoint){await this.ctx.storage.delete('record');await this.ctx.storage.deleteAlarm()}
          break
        }
        // Do not log endpoints, habit names, or credentials.
        console.warn('Push delivery failed:',e.status||'network')
      }
    }
  }
}
