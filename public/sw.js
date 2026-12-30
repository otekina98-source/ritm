const CACHE='ritm-shell-v1'
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE)
  const response=await fetch('/',{cache:'reload'})
  if(!response.ok)throw new Error('shell unavailable')
  const html=await response.clone().text()
  const urls=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1])
  await cache.put('/',response)
  await cache.addAll(['/manifest.webmanifest','/icon-192.png','/icon-512.png',...urls])
  await self.skipWaiting()
 })())
})
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key!==CACHE&&key.startsWith('ritm-shell-'))await caches.delete(key);await self.clients.claim()})()))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return
 if(event.request.mode==='navigate'){
  event.respondWith(fetch(event.request).catch(()=>caches.match('/')));return
 }
 if(url.pathname.startsWith('/assets/')||['/manifest.webmanifest','/icon-192.png','/icon-512.png'].includes(url.pathname)){
  event.respondWith((async()=>{const cache=await caches.open(CACHE);const cached=await cache.match(event.request);if(cached)return cached;const r=await fetch(event.request);if(r.ok)await cache.put(event.request,r.clone());return r})())
 }
})
self.addEventListener('push',event=>{
 let data={title:'Ритм',body:'Пора заглянуть в приложение'}
 try{data={...data,...event.data.json()}}catch{}
 event.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:'/icon-192.png',badge:'/icon-192.png',tag:data.tag||'ritm',data:{url:'/'}}))
})
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const w of windows)if(w.url.startsWith(self.location.origin)){await w.focus();return}await self.clients.openWindow('/')})())})
