import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dueReminders,validSchedule,localParts} from '../server/schedule.js'
const time=new Date('2027-01-01T07:00:15Z')
const record={timezone:'Europe/Moscow',date:'2027-01-01',completed:[],sent:{},habits:[{id:'one',name:'Дорожка',time:'10:00',days:[4],created:'2027-01-01'}]}
test('Москва, пятница, 10:00',()=>{assert.deepEqual(localParts(time,record.timezone),{date:'2027-01-01',time:'10:00',day:4});assert.equal(dueReminders(record,time).length,1)})
test('выполненные и уже отправленные не повторяются',()=>{assert.equal(dueReminders({...record,completed:['one']},time).length,0);assert.equal(dueReminders({...record,sent:{one:'2027-01-01'}},time).length,0)})
test('другой день и время не отправляются',()=>{assert.equal(dueReminders(record,new Date('2027-01-01T07:01:00Z')).length,0);assert.equal(dueReminders(record,new Date('2027-01-02T07:00:00Z')).length,0)})
test('валидация расписания',()=>{assert.ok(validSchedule(record));assert.equal(validSchedule({...record,timezone:'INVALID'}),false);assert.equal(validSchedule({...record,habits:[{...record.habits[0],time:'25:00'}]}),false)})
