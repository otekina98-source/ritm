import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildPushPayload} from '@block65/webcrypto-web-push'
const b64=v=>Buffer.from(v).toString('base64url')
test('Web Push: ключи P-256 и шифрование уведомления для Apple',async()=>{
 const signing=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
 const publicKey=b64(await crypto.subtle.exportKey('raw',signing.publicKey))
 const privateKey=(await crypto.subtle.exportKey('jwk',signing.privateKey)).d
 const recipient=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits'])
 const subscription={endpoint:'https://web.push.apple.com/example',expirationTime:null,keys:{p256dh:b64(await crypto.subtle.exportKey('raw',recipient.publicKey)),auth:b64(crypto.getRandomValues(new Uint8Array(16)))}}
 const payload=await buildPushPayload({data:JSON.stringify({title:'Ритм',body:'Пора заниматься'}),options:{ttl:300}},subscription,{publicKey,privateKey,subject:'https://ritm.example.com'})
 assert.equal(publicKey.length,87)
 assert.equal(payload.headers['content-encoding'],'aes128gcm')
 assert.equal(payload.body.byteLength,4096)
 assert.equal(payload.method.toUpperCase(),'POST')
})
