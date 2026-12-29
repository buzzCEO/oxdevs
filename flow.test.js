// Runs the real handler against in-memory Firebase and fake PhonePe/Gmail.
const test=require('node:test'),assert=require('node:assert'),Module=require('module');
const store=new Map(),mails=[];let payState='PENDING',mailDown=false,payDown=false;
const doc=path=>({path,id:path.split('/')[1],get:async()=>({exists:store.has(path),data:()=>store.has(path)?{...store.get(path)}:undefined}),
  set:async v=>void store.set(path,{...v}),update:async v=>void store.set(path,{...store.get(path),...v}),delete:async()=>void store.delete(path)});
const db={doc,collection:name=>({where:(field,op,value)=>({get:async()=>({docs:[...store.entries()].filter(([p,v])=>p.startsWith(name+'/')&&v[field]===value).map(([p,v])=>({id:p.split('/')[1],data:()=>({...v})}))})})}),runTransaction:async f=>f({get:r=>r.get(),set:(r,v)=>r.set(v),update:(r,v)=>r.update(v),delete:r=>r.delete()})};
const users={buyer:{uid:'b',email:'buyer@x.com',email_verified:true},boss:{uid:'o',email:'oxdevsteam@gmail.com',email_verified:true},boss2:{uid:'p',email:'prototypeofficial12ka4@gmail.com',email_verified:true}};
const fake={'firebase-admin/app':{initializeApp(){},cert(){}},'firebase-admin/firestore':{getFirestore:()=>db},'firebase-admin/auth':{getAuth:()=>({verifyIdToken:async t=>{if(!users[t])throw Error('bad');return users[t]}})}};
const load=Module._load;Module._load=function(n,...a){return fake[n]||load.call(this,n,...a)};
for(const k of 'PHONEPE_CLIENT_ID PHONEPE_CLIENT_SECRET PHONEPE_CLIENT_VERSION PHONEPE_WEBHOOK_USER PHONEPE_WEBHOOK_PASS GMAIL_CLIENT_ID GMAIL_CLIENT_SECRET GMAIL_REFRESH_TOKEN'.split(' '))process.env[k]='x';
process.env.SITE_URL='https://s.test';
global.fetch=async(url,init)=>{const json=v=>({ok:true,json:async()=>v});url=String(url);
  if(url.includes('gmail.googleapis')){if(mailDown)return {ok:false,status:500};mails.push(Buffer.from(JSON.parse(init.body).raw,'base64url').toString());return json({})}
  if(url.includes('token'))return json({access_token:'t'});
  if(url.includes('/pay')){if(payDown)throw new Error('simulated network timeout');return json({orderId:'PP1',redirectUrl:'https://mercury.phonepe.com/x'})}
  const merchantOrderId=url.split('/order/')[1]?.split('/status')[0];
  return json({orderId:'PP1',merchantOrderId,state:payState,amount:50000,paymentDetails:[{state:payState,transactionId:'T1',amount:50000}]})};
const {handler}=require('../netlify/functions/api');
const call=async(action,who,body)=>{const r=await handler({httpMethod:'POST',headers:{authorization:'Bearer '+who},queryStringParameters:{action},body:JSON.stringify(body)});return {code:r.statusCode,...JSON.parse(r.body)}};
store.set('products/p1',{name:'Kit',cat:'UI',price:500,status:'live'});store.set('products/p2',{name:'Draft',price:500,status:'draft'});
let id;
test('checkout validation',async()=>{
  assert.equal((await call('create','nobody',{})).code,401);
  assert.equal((await call('create','buyer',{productId:'p1',email:'bad'})).code,400);
  assert.equal((await call('create','buyer',{productId:'p2',email:'d@x.com'})).code,400)});
test('server price, no duplicate order',async()=>{
  const body={productId:'p1',email:'d@x.com',price:1};
  const a=await call('create','buyer',body),b=await call('create','buyer',body),other=await call('create','buyer',{...body,email:'different@x.com'});assert.equal(a.url,b.url);assert.equal(other.code,409);
  const orders=[...store.keys()].filter(k=>k.startsWith('orders/'));assert.equal(orders.length,1);id=orders[0].slice(7);assert.equal(store.get(orders[0]).amount,500)});
test('cannot deliver unpaid; buyer cannot use founder actions',async()=>{
  assert.equal((await call('delivery','boss',{orderId:id,delivery:'delivered'})).code,400);assert.equal((await call('delivery','boss',{orderId:id,delivery:'cancelled'})).code,400);
  assert.equal((await call('delivery','buyer',{orderId:id,delivery:'delivered'})).code,403);
  assert.equal((await call('resend','buyer',{orderId:id})).code,403)});
test('failed email is retried by resend, never doubled',async()=>{
  payState='COMPLETED';mailDown=true;assert.equal((await call('verify','buyer',{orderId:id})).status,'paid');assert.equal(mails.length,0);
  mailDown=false;assert.equal((await call('resend','boss',{orderId:id})).sent,true);
  await call('verify','buyer',{orderId:id});await call('resend','boss2',{orderId:id});assert.equal(mails.length,3);
  assert(mails[0].includes('From: OX DEVS <oxdevsteam@gmail.com>')&&mails[0].includes('To: d@x.com'))});
test('delivery emails the buyer once',async()=>{
  assert.equal((await call('delivery','boss',{orderId:id,delivery:'cancelled'})).code,400);assert.equal((await call('delivery','boss2',{orderId:id,delivery:'processing'})).code,200);
  assert.equal((await call('delivery','boss',{orderId:id,delivery:'delivered'})).mail,'sent');
  await call('delivery','boss',{orderId:id,delivery:'delivered'});assert.equal(mails.length,4);
  assert.equal((await call('delivery','boss',{orderId:id,delivery:'cancelled'})).code,400)});

test('failed provider status releases only that order checkout lock',async()=>{
  store.set('products/p3',{name:'Kit 3',cat:'UI',price:700,status:'live'});
  payState='PENDING';
  const first=await call('create','buyer',{productId:'p3',email:'first@x.com'});
  assert.equal(first.code,200);
  const orderPath=[...store.keys()].filter(k=>k.startsWith('orders/')).find(k=>store.get(k).productId==='p3');
  const failedId=orderPath.slice('orders/'.length);
  assert.equal(store.get('limits/b_p3').orderId,failedId);
  payState='FAILED';
  assert.equal((await call('verify','buyer',{orderId:failedId})).status,'failed');
  assert.equal(store.has('limits/b_p3'),false);
  payState='PENDING';
  const retry=await call('create','buyer',{productId:'p3',email:'second@x.com'});
  assert.equal(retry.code,200);
  assert.notEqual(store.get('limits/b_p3').orderId,failedId);
  payState='COMPLETED';
});

test('stale legacy checkout locks are recovered only after checking old orders',async()=>{
  store.set('limits/b_p4',{at:Date.now()-16*60*1000,email:'old@x.com',amount:600,url:'https://old'});
  store.set('products/p4',{name:'Kit 4',cat:'UI',price:600,status:'live'});
  const retry=await call('create','buyer',{productId:'p4',email:'new@x.com'});
  assert.equal(retry.code,200);
  assert.ok(store.get('limits/b_p4').orderId);

  store.set('limits/b_p5',{at:Date.now()-16*60*1000,email:'old@x.com',amount:800,url:'https://old'});
  store.set('products/p5',{name:'Kit 5',cat:'UI',price:800,status:'live'});
  store.set('orders/ox_legacy5',{uid:'b',productId:'p5',providerOrderId:'PP1',status:'pending',delivery:'pending',amount:800,currency:'INR',email:'old@x.com',name:'Kit 5'});
  payState='PENDING';
  const blocked=await call('create','buyer',{productId:'p5',email:'new@x.com'});
  assert.equal(blocked.code,409);
  assert.equal(store.get('limits/b_p5').orderId,undefined);
  store.delete('orders/ox_legacy5');
});

test('ambiguous PhonePe creation timeout keeps the checkout locked until status is confirmed',async()=>{
  store.set('products/p6',{name:'Kit 6',cat:'UI',price:500,status:'live'});
  payState='PENDING';payDown=true;
  const first=await call('create','buyer',{productId:'p6',email:'timeout@x.com'});
  assert.equal(first.code,500);
  const orderPath=[...store.keys()].find(k=>k.startsWith('orders/')&&store.get(k).productId==='p6');
  const pendingId=orderPath.slice('orders/'.length);
  assert.equal(store.get(orderPath).status,'created');
  assert.equal(store.get('limits/b_p6').orderId,pendingId);
  const blocked=await call('create','buyer',{productId:'p6',email:'different@x.com'});
  assert.equal(blocked.code,409);
  payDown=false;payState='FAILED';
  assert.equal((await call('verify','buyer',{orderId:pendingId})).status,'failed');
  assert.equal(store.has('limits/b_p6'),false);
  payState='PENDING';
});
