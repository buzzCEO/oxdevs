// Runs the real functions/index.js with in-memory stand-ins for Firestore, Storage and Razorpay.
// Usage (after `cd functions && npm install`):  node --test tests/backend.test.js
const {test,beforeEach}=require('node:test'),assert=require('node:assert'),Module=require('module'),crypto=require('crypto'),path=require('path');
Object.assign(process.env,{RZP_KEY_ID:'rzp_test_fake',RZP_KEY_SECRET:'ks',RZP_WEBHOOK_SECRET:'hs'});
const DB=new Map(),FILES=new Map(),RZ={orders:{},payments:{},n:0},signed=[];
const copy=v=>v===undefined?v:structuredClone(v);
const ref=p=>({get:async()=>({exists:DB.has(p),data:()=>copy(DB.get(p))}),set:async v=>DB.set(p,copy(v)),update:async v=>DB.set(p,{...DB.get(p),...copy(v)})});
const query=(c,w)=>({where:(f,_,v)=>query(c,[...w,[f,v]]),get:async()=>({docs:[...DB].filter(([k,d])=>k.startsWith(c+'/')&&w.every(([f,v])=>d[f]===v)).map(([,d])=>({data:()=>copy(d)}))})});
let lock=Promise.resolve();
const fdb={doc:ref,collection:c=>query(c,[]),runTransaction:f=>{const run=lock.then(async()=>{const ops=[];await f({get:r=>r.get(),set:(r,v)=>ops.push(()=>r.set(v)),update:(r,v)=>ops.push(()=>r.update(v))});for(const o of ops)await o()});lock=run.catch(()=>{});return run}};
const bucket={file:p=>({exists:async()=>[FILES.has(p)],getMetadata:async()=>[{contentDisposition:FILES.get(p)}],getSignedUrl:async o=>{signed.push({p,...o});return ['https://signed.example/'+p]}})};
function Razorpay(){return {orders:{create:async o=>{const id='order_'+(++RZ.n);RZ.orders[id]={id,...o,status:'created',amount_paid:0};return copy(RZ.orders[id])},fetch:async id=>copy(RZ.orders[id])},payments:{fetch:async id=>copy(RZ.payments[id])}}}
const fakes={'firebase-admin':{initializeApp(){},firestore:()=>fdb,auth:()=>({getUser:async uid=>({email:uid+'@x.com'})}),storage:()=>({bucket:()=>bucket})},razorpay:Razorpay},load=Module._load;
Module._load=function(r,...a){return fakes[r]||load.call(this,r,...a)};
const fns=require(path.join(__dirname,'../functions/index.js'));

const OWNER='prototypeofficial12ka4@gmail.com';
const user=(uid,email=uid+'@x.com',email_verified=true)=>({uid,token:{email,email_verified}});
const call=(n,data,auth)=>fns[n].run({data,auth,rawRequest:{}});
const hmac=(k,d)=>crypto.createHmac('sha256',k).update(d).digest('hex');
const rejects=(p,code)=>assert.rejects(p,e=>e.code===code,'expected '+code);
function pay(orderId,{status='captured',amount}={}){
  const o=RZ.orders[orderId],id='pay_'+(++RZ.n);amount??=o.amount;
  RZ.payments[id]={id,order_id:orderId,amount,status,currency:'INR'};
  if(status==='captured')Object.assign(o,{status:'paid',amount_paid:amount});
  return {razorpay_order_id:orderId,razorpay_payment_id:id,razorpay_signature:hmac('ks',orderId+'|'+id)};
}
function hook(orderId,paymentId,{secret='hs',event='order.paid',entity=RZ.orders[orderId]}={}){
  const body={event,payload:{order:{entity},payment:{entity:{id:paymentId}}}},rawBody=Buffer.from(JSON.stringify(body));
  const res={code:200,status(c){this.code=c;return this},end(){return this},on(){},setHeader(){}};
  return Promise.resolve(fns.razorpayWebhook({body,rawBody,get:()=>hmac(secret,rawBody),headers:{},method:'POST'},res)).then(()=>res.code);
}
const purchases=()=>[...DB.keys()].filter(k=>k.startsWith('purchases/'));
beforeEach(()=>{DB.clear();FILES.clear();signed.length=0;DB.set('sellers/seller@x.com',{added:1});
  const add=(id,o)=>{DB.set('products/'+id,{status:'live',name:id,cat:'UI',price:100,sellerUid:'seller',official:false,path:'files/seller/'+id,...o});FILES.set('files/seller/'+id,`attachment; filename="${id}.zip"`)};
  add('paid',{});add('free',{price:0});add('pending',{status:'pending'});
  add('official',{official:true,sellerUid:'boss'});add('pass',{official:true,sellerUid:'boss',cat:'Lifetime',price:999});});

test('checkout requires sign-in and a product that is for sale',async()=>{
  await rejects(call('createOrder',{productId:'paid'}),'unauthenticated');
  await rejects(call('createOrder',{productId:'free'},user('u')),'failed-precondition');
  await rejects(call('createOrder',{productId:'pending'},user('u')),'failed-precondition');
  await rejects(call('createOrder',{productId:'paid'},user('seller')),'failed-precondition');
  await rejects(call('createOrder',{productId:'a/b'},user('u')),'invalid-argument');
});
test('a removed seller cannot make new sales, past buyers keep access',async()=>{
  DB.set('purchases/u_paid',{uid:'u',productId:'paid'});DB.delete('sellers/seller@x.com');
  await rejects(call('createOrder',{productId:'paid'},user('v')),'failed-precondition');
  await call('getDownload',{productId:'paid'},user('u'));
  await call('createOrder',{productId:'official'},user('v'));
});
test('price comes from the database, not the browser',async()=>{
  const {orderId}=await call('createOrder',{productId:'paid',price:1,amount:1},user('u'));
  assert.equal(RZ.orders[orderId].amount,10000);
});
test('a captured payment unlocks once, with a 90/10 record',async()=>{
  const {orderId}=await call('createOrder',{productId:'paid'},user('u')),p=pay(orderId);
  await call('verifyPayment',p,user('u'));await call('verifyPayment',p,user('u'));
  assert.equal(await hook(orderId,p.razorpay_payment_id),200);assert.equal(await hook(orderId,p.razorpay_payment_id),200);
  assert.deepEqual(purchases(),['purchases/u_paid']);
  const r=DB.get('purchases/u_paid');assert.equal(r.fee,10);assert.equal(r.amount-r.fee,90);assert.equal(r.paymentId,p.razorpay_payment_id);
});
test('bad signature, another user, uncaptured or short payments unlock nothing',async()=>{
  const make=async()=>(await call('createOrder',{productId:'paid'},user('u'))).orderId;
  const good=pay(await make());
  await rejects(call('verifyPayment',{...good,razorpay_signature:'0'.repeat(64)},user('u')),'permission-denied');
  await rejects(call('verifyPayment',{...good,razorpay_signature:'é'.repeat(64)},user('u')),'permission-denied');
  await rejects(call('verifyPayment',good,user('other')),'permission-denied');
  await rejects(call('verifyPayment',pay(await make(),{status:'authorized'}),user('u')),'failed-precondition');
  await rejects(call('verifyPayment',pay(await make(),{status:'failed'}),user('u')),'failed-precondition');
  await rejects(call('verifyPayment',pay(await make(),{amount:100}),user('u')),'failed-precondition');
  assert.equal(purchases().length,0);
});
test('webhook: rejects forged calls, ignores other events and wrong amounts, unlocks real ones',async()=>{
  const {orderId}=await call('createOrder',{productId:'paid'},user('u')),p=pay(orderId),id=p.razorpay_payment_id;
  assert.equal(await hook(orderId,id,{secret:'wrong'}),400);
  await hook(orderId,id,{event:'payment.failed'});
  await hook(orderId,id,{entity:{...RZ.orders[orderId],amount_paid:100}});
  await hook('order_unknown',id,{entity:{id:'order_unknown'}});
  assert.equal(purchases().length,0);
  await hook(orderId,id);assert.equal(purchases().length,1);
});
test('a second paid order keeps the first record and is flagged for refund',async()=>{
  const a=(await call('createOrder',{productId:'paid'},user('u'))).orderId,b=(await call('createOrder',{productId:'paid'},user('u'))).orderId;
  const pa=pay(a),pb=pay(b);
  await Promise.all([call('verifyPayment',pa,user('u')),call('verifyPayment',pb,user('u')),hook(a,pa.razorpay_payment_id),hook(b,pb.razorpay_payment_id)]);
  assert.equal(purchases().length,1);assert.equal(DB.get('purchases/u_paid').orderId,a);
  assert.equal(DB.get('orders/'+b).status,'duplicate');assert.equal(DB.get('orders/'+a).status,'paid');
});
test('a purchase removed after a refund is not restored by a webhook retry',async()=>{
  const {orderId}=await call('createOrder',{productId:'paid'},user('u')),p=pay(orderId);
  await call('verifyPayment',p,user('u'));DB.delete('purchases/u_paid');
  await hook(orderId,p.razorpay_payment_id);assert.equal(purchases().length,0);
});
test('downloads are limited to people entitled to them',async()=>{
  await call('getDownload',{productId:'free'});
  await rejects(call('getDownload',{productId:'paid'}),'permission-denied');
  await rejects(call('getDownload',{productId:'paid'},user('u')),'permission-denied');
  await rejects(call('getDownload',{productId:'paid'},user('x',OWNER,false)),'permission-denied');
  await rejects(call('getDownload',{productId:'nope'},user('u')),'not-found');
  await call('getDownload',{productId:'paid'},user('seller'));
  await call('getDownload',{productId:'paid'},user('x',OWNER));
  DB.set('purchases/u_paid',{uid:'u',productId:'paid'});await call('getDownload',{productId:'paid'},user('u'));
  const link=signed.at(-1);
  assert.equal(link.responseDisposition,'attachment; filename="paid.zip"');assert.ok(link.expires-Date.now()<=600000);
});
test('lifetime pass covers official products only, and is not charged again',async()=>{
  DB.set('purchases/u_pass',{uid:'u',productId:'pass'});
  await call('getDownload',{productId:'official'},user('u'));
  await rejects(call('getDownload',{productId:'paid'},user('u')),'permission-denied');
  await rejects(call('createOrder',{productId:'official'},user('u')),'already-exists');
  await call('createOrder',{productId:'paid'},user('u'));
});
test('a missing file gives a clear error',async()=>{
  FILES.clear();await rejects(call('getDownload',{productId:'free'}),'not-found');
});
