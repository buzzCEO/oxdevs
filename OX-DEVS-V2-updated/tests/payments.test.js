const {test}=require('node:test'),assert=require('node:assert');
const {check,settle,completedPayments}=require('../netlify/functions/lib/core');
const phonepe=require('../netlify/functions/lib/phonepe');
const {validHook}=phonepe;
const order={uid:'u',productId:'p',amount:100,currency:'INR',providerOrderId:'P1',status:'pending',official:false};
const ok={orderId:'P1',state:'COMPLETED',amount:10000,paymentDetails:[{state:'COMPLETED',amount:10000,transactionId:'T1'}]};
test('validates order and each completed payment amount',()=>{
  assert.equal(check(order,ok),'paid');
  assert.equal(check(order,{...ok,amount:'10000',paymentDetails:[{...ok.paymentDetails[0],amount:'10000'}]}),'paid');
  for(const bad of [{orderId:'P2'},{amount:1},{currency:'USD'},{paymentDetails:[]},{paymentDetails:[{...ok.paymentDetails[0],amount:1}]}])
    assert.equal(check(order,{...ok,...bad}),'mismatch');
  assert.equal(check(order,{...ok,state:'PENDING',paymentDetails:[{state:'PENDING',amount:10000,transactionId:'T1'}]}),'pending');
  assert.equal(check(order,{...ok,state:'FAILED'}),'paid');
  assert.equal(check(order,{...ok,state:'EXPIRED',paymentDetails:[] }),'failed');
  assert.equal(check(order,{...ok,paymentDetails:[...ok.paymentDetails,{state:'COMPLETED',amount:9000,transactionId:'T2'}]}),'mismatch');
});
test('deduplicates provider transaction IDs and keeps all unique completed attempts',()=>{
  const p=[...ok.paymentDetails,{...ok.paymentDetails[0]},{state:'FAILED',amount:10000,transactionId:'T3'},{state:'COMPLETED',amount:10000,transactionId:'T2'}];
  assert.deepEqual(completedPayments({...ok,paymentDetails:p}).map(x=>x.transactionId),['T1','T2']);
  assert.equal(check(order,{...ok,paymentDetails:p}),'paid');
});
test('repeats grant once; second order is duplicate; refunded stays revoked',async()=>{
  const d=new Map([['orders/a',order],['orders/b',order]]);
  const db={doc:k=>k,runTransaction:f=>f({get:async k=>({data:()=>d.get(k)}),set:(k,v)=>d.set(k,v),update:(k,v)=>d.set(k,{...d.get(k),...v})})};
  await settle(db,'a',ok);await settle(db,'a',ok);await settle(db,'b',ok);
  assert.equal(d.get('purchases/u_p').orderId,'a');assert.equal(d.get('purchases/u_p').fee,10);
  assert.equal(d.get('orders/b').status,'duplicate');
  d.delete('purchases/u_p');d.set('orders/a',{...order,status:'refunded'});await settle(db,'a',ok);
  assert.ok(!d.has('purchases/u_p'));
});
test('multiple completed payments are stored as separate payment IDs without duplicate access',async()=>{
  const d=new Map([['orders/a',{...order,providerOrderId:'P1'}]]);
  const db={doc:k=>k,runTransaction:f=>f({get:async k=>({data:()=>d.get(k)}),set:(k,v)=>d.set(k,v),update:(k,v)=>d.set(k,{...d.get(k),...v})})};
  const multi={...ok,paymentDetails:[...ok.paymentDetails,{state:'COMPLETED',amount:10000,transactionId:'T2'}]};
  assert.equal(await settle(db,'a',multi),'duplicate_payments');
  assert.deepEqual(d.get('orders/a').paymentIds,['T1','T2']);
  assert.deepEqual(d.get('orders/a').duplicatePaymentIds,['T2']);
  assert.equal(d.get('purchases/u_p').paymentId,'T1');
  assert.equal(await settle(db,'a',multi),'duplicate_payments');
  assert.equal(d.get('purchases/u_p').paymentId,'T1');
});
test('webhook auth rejects invalid credentials',()=>{assert.ok(!validHook('u','p','nope'));assert.ok(!validHook('','',''))});

test('a new charge after a completed refund is flagged without restoring access',async()=>{
  const d=new Map([['orders/a',{...order,status:'refunded',refundedPaymentIds:['T1']}]]);
  const db={doc:k=>k,runTransaction:f=>f({get:async k=>({data:()=>d.get(k)}),set:(k,v)=>d.set(k,v),update:(k,v)=>d.set(k,{...d.get(k),...v})})};
  const two={...ok,paymentDetails:[...ok.paymentDetails,{state:'COMPLETED',amount:10000,transactionId:'T2'}]};
  assert.equal(await settle(db,'a',two),'duplicate_payments');await settle(db,'a',two);
  assert.equal(d.get('orders/a').status,'duplicate');assert.ok(!d.has('purchases/u_p'));
});

test('PhonePe remains sandbox-only even if production is accidentally configured',()=>{
  const previous=process.env.PHONEPE_ENV;
  process.env.PHONEPE_ENV='production';
  assert.equal(phonepe.isLive(),false);
  assert.match(phonepe.base(),/api-preprod\.phonepe\.com\/apis\/pg-sandbox$/);
  if(previous===undefined)delete process.env.PHONEPE_ENV;else process.env.PHONEPE_ENV=previous;
});
