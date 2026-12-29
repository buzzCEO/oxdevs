// Regression tests: stuck checkout locks and silent email failures.
const test=require('node:test'),assert=require('node:assert'),Module=require('module');
const store=new Map(),payIds=[];let status='unknown',payFails=true,gmail='ok',sent=0;
const doc=path=>({path,id:path.split('/')[1],get:async()=>({exists:store.has(path),data:()=>store.has(path)?{...store.get(path)}:undefined}),
  set:async v=>void store.set(path,{...v}),update:async v=>void store.set(path,{...store.get(path),...v}),delete:async()=>void store.delete(path)});
const db={doc,runTransaction:async f=>f({get:r=>r.get(),set:(r,v)=>r.set(v),update:(r,v)=>r.update(v),delete:r=>r.delete()})};
const users={buyer:{uid:'b',email:'b@x.com',email_verified:true},boss:{uid:'o',email:'oxdevsteam@gmail.com',email_verified:true}};
const fake={'firebase-admin/app':{initializeApp(){},cert(){}},'firebase-admin/firestore':{getFirestore:()=>db},'firebase-admin/auth':{getAuth:()=>({verifyIdToken:async t=>users[t]})}};
const load=Module._load;Module._load=function(n,...a){return fake[n]||load.call(this,n,...a)};
for(const k of 'PHONEPE_CLIENT_ID PHONEPE_CLIENT_SECRET PHONEPE_CLIENT_VERSION PHONEPE_WEBHOOK_USER PHONEPE_WEBHOOK_PASS GMAIL_CLIENT_ID GMAIL_CLIENT_SECRET GMAIL_REFRESH_TOKEN'.split(' '))process.env[k]='x';
process.env.SITE_URL='https://s.test';
global.fetch=async(url,init)=>{const json=v=>({ok:true,json:async()=>v});url=String(url);
  if(url.includes('gmail.googleapis')){if(gmail==='timeout')throw new Error('timed out');if(gmail==='denied')return {ok:false,status:403};sent++;return json({})}
  if(url.includes('oauth'))return json({access_token:'t'});
  if(url.endsWith('/pay')){const b=JSON.parse(init.body);payIds.push(b.merchantOrderId);assert.equal(b.expireAfter,1200);if(payFails)throw new Error('network');return json({orderId:'PP1',redirectUrl:'https://mercury.phonepe.com/x'})}
  const merchantOrderId=url.split('/order/')[1].split('/status')[0];
  if(status==='unknown')return {ok:false,status:400,json:async()=>({code:'MERCHANT_ORDER_MAPPING_NOT_FOUND'})};
  if(status==='down')return {ok:false,status:503,json:async()=>({})};
  return json({orderId:'PP1',merchantOrderId,state:status,amount:50000,paymentDetails:status==='COMPLETED'?[{state:status,transactionId:'T1',amount:50000}]:[]})};
const {handler}=require('../netlify/functions/api');
const call=async(action,who,body)=>{const r=await handler({httpMethod:'POST',headers:{authorization:'Bearer '+who},queryStringParameters:{action},body:JSON.stringify(body)});return {code:r.statusCode,...JSON.parse(r.body)}};
const buy=(email='b@x.com')=>call('create','buyer',{productId:'p',email});
const age=()=>store.set('limits/b_p',{...store.get('limits/b_p'),at:Date.now()-180000});
store.set('products/p',{name:'Kit',cat:'UI',price:500,status:'live'});
let id;
test('failed create stays locked while status is unavailable',async()=>{
  assert.equal((await buy()).code,500);id=store.get('limits/b_p').orderId;
  assert.equal((await buy()).code,409);age();status='down';
  assert.equal((await buy()).code,409);assert.equal(store.get('limits/b_p').orderId,id);assert.equal(payIds.length,1)});
test('order unknown to PhonePe resumes under the same ID, never a second order',async()=>{
  status='unknown';payFails=false;
  assert.equal((await buy('other@x.com')).code,409);
  const r=await buy();assert.equal(r.code,200);assert.deepEqual(payIds,[id,id]);
  assert.equal([...store.keys()].filter(k=>k.startsWith('orders/')).length,1);assert.equal(store.get('limits/b_p').orderId,id)});
test('lock without an order record is resumed with its own ID',async()=>{
  store.delete('orders/'+id);store.set('limits/b_p',{at:0,orderId:id,email:'b@x.com',amount:500,state:'creating'});
  assert.equal((await buy()).code,200);assert.equal(payIds.at(-1),id)});
test('pending stays locked; expired releases and allows a new order',async()=>{
  status='PENDING';assert.equal((await buy('other@x.com')).code,409);assert.equal(store.get('limits/b_p').orderId,id);
  status='FAILED';assert.equal((await buy()).code,200);assert.notEqual(store.get('limits/b_p').orderId,id);id=store.get('limits/b_p').orderId});
const order=()=>store.get('orders/'+id);
test('email failures are recorded and retried once by the founder',async()=>{
  status='COMPLETED';gmail='denied';await call('verify','buyer',{orderId:id});
  for(const k of ['buyer','owner0','owner1'])assert.equal(order()['mail_'+k],'failed');
  assert.equal(order().mailError_buyer,'Gmail HTTP 403');
  gmail='ok';assert.equal((await call('resend','boss',{orderId:id})).sent,true);
  await call('resend','boss',{orderId:id});assert.equal(sent,3)});
test('uncertain delivery email is not resent automatically',async()=>{
  gmail='timeout';await call('delivery','boss',{orderId:id,delivery:'delivered'});assert.equal(order().mail_delivery,'unknown');
  gmail='ok';await call('delivery','boss',{orderId:id,delivery:'delivered'});assert.equal(sent,3);
  assert.equal((await call('resend','boss',{orderId:id})).sent,true);assert.equal(sent,4)});
