import express from 'express'
import * as webpush from 'web-push'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {dueReminders,validSchedule} from './schedule.js'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const dir=process.env.DATA_DIR||path.join(root,'data')
fs.mkdirSync(dir,{recursive:true,mode:0o700})
const keypath=path.join(dir,'vapid.json')
if(!fs.existsSync(keypath))fs.writeFileSync(keypath,JSON.stringify(webpush.generateVAPIDKeys()),{mode:0o600})
const keys=JSON.parse(fs.readFileSync(keypath,'utf8'))
webpush.setVapidDetails(process.env.VAPID_SUBJECT||'mailto:admin@example.com',keys.publicKey,keys.privateKey)
const dbpath=path.join(dir,'subscriptions.json')
let db=fs.existsSync(dbpath)?JSON.parse(fs.readFileSync(dbpath,'utf8')):{}
function persist(){const tmp=dbpath+'.tmp';fs.writeFileSync(tmp,JSON.stringify(db),{mode:0o600});fs.renameSync(tmp,dbpath)}
const app=express()
app.disable('x-powered-by')
app.use(express.json({limit:'80kb'}))
app.use('/api',(req,res,next)=>{
 res.set('Cache-Control','no-store')
 // Same-origin requests only; requests from non-browser clients still require a random capability.
 if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Origin'})
 next()
})
const tokenKey=req=>{const token=(req.get('authorization')||'').replace(/^Bearer /,'');return /^[A-Za-z0-9-]{32,120}$/.test(token)?createHash('sha256').update(token).digest('hex'):null}
function auth(req,res,next){const key=tokenKey(req);if(!key||!db[key])return res.status(401).json({error:'Не подключено'});req.key=key;next()}
function allowedEndpoint(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||u.hostname==='wns2-bl2p.wns.windows.com')}catch{return false}}
app.get('/api/key',(_req,res)=>res.json({key:keys.publicKey}))
app.post('/api/subscribe',(req,res)=>{
 const key=tokenKey(req),s=req.body?.subscription
 if(!key||!allowedEndpoint(s?.endpoint)||typeof s?.keys?.p256dh!=='string'||typeof s?.keys?.auth!=='string'||s.keys.p256dh.length>200||s.keys.auth.length>100)return res.status(400).json({error:'Недопустимая подписка'})
 if(!db[key]&&Object.keys(db).length>=100)return res.status(429).json({error:'Лимит устройств'})
 db[key]={...db[key],subscription:s,habits:db[key]?.habits||[],sent:db[key]?.sent||{},timezone:db[key]?.timezone||'UTC'}
 persist();res.json({ok:true})
})
app.post('/api/schedule',auth,(req,res)=>{
 const data=req.body
 if(!validSchedule(data))return res.status(400).json({error:'Некорректное расписание'})
 const {timezone,habits,completed,date}=data;Object.assign(db[req.key],{timezone,habits:habits.map(({id,name,time,days,created})=>({id,name,time,days,created})),completed,date});persist();res.json({ok:true})
})
async function send(record,payload){await webpush.sendNotification(record.subscription,JSON.stringify(payload),{TTL:300,timeout:10000})}
const isGone=e=>e.statusCode===410||e.statusCode===404
app.post('/api/test',auth,async(req,res)=>{
 const record=db[req.key];if(Date.now()-(record.lastTest||0)<10000)return res.status(429).json({error:'Подождите 10 секунд'})
 record.lastTest=Date.now();persist()
 try{await send(record,{title:'Ритм',body:'Уведомления работают!',tag:'ritm-test'});res.json({ok:true})}
 catch(e){if(isGone(e)){delete db[req.key];persist()}res.status(502).json({error:'Не удалось отправить уведомление'})}
})
app.post('/api/disconnect',auth,(req,res)=>{delete db[req.key];persist();res.json({ok:true})})
app.get('/api/health',(_req,res)=>res.json({ok:true}))
let processing=false
async function tick(){
 if(processing)return;processing=true
 try{
  for(const [key,record] of Object.entries(db)){
   for(const due of dueReminders(record,new Date())){
    record.sent[due.id]=due.date
    persist()
    try{await send(record,{title:'Ритм',body:'Пора: '+due.name,tag:'ritm-'+due.id})}
    catch(e){if(isGone(e)){delete db[key];persist();break}console.warn('Ошибка отправки уведомления:',e.statusCode||e.message)}
   }
  }
 }finally{processing=false}
}
const interval=setInterval(()=>tick().catch(console.error),15000);interval.unref()
app.use('/api',(_req,res)=>res.status(404).json({error:'Не найдено'}))
const dist=path.join(root,'dist')
app.use(express.static(dist,{index:'index.html',setHeaders:(res,file)=>{if(file.endsWith('sw.js'))res.set('Cache-Control','no-cache')}}))
app.get(/.*/,(_req,res)=>{if(fs.existsSync(path.join(dist,'index.html')))res.sendFile(path.join(dist,'index.html'));else res.status(503).send('Сначала npm run build, либо откройте Vite на порту 5173.')})
app.use((err,_req,res,_next)=>{console.error(err.message);res.status(400).json({error:'Некорректный запрос'})})
const port=Number(process.env.PORT)||3001
app.listen(port,'0.0.0.0',()=>console.log('Ритм: http://localhost:'+port))
