const {test}=require('node:test'),assert=require('node:assert');
function setup(){
  const d=new Map([['orders/a',{uid:'u',productId:'p',amount:100,status:'paid',name:'n',paymentId:'T',paymentIds:['T','T2']}],['purchases/u_p',{orderId:'a',sellerUid:'s',amount:100,fee:10,official:false}]]);
  let n=0;
  const col=(c,w)=>({doc:()=>c+'/'+(++n),where:(f,_,v)=>col(c,[f,v])&&{c,f,v}});
  const t={get:async k=>typeof k==='string'?{exists:d.has(k),data:()=>d.get(k)}:{docs:[...d].filter(([key,x])=>key.startsWith(k.c+'/')&&x[k.f]===k.v).map(([,x])=>({data:()=>x}))},
    set:(k,v)=>d.set(k,v),update:(k,v)=>d.set(k,{...d.get(k),...v}),delete:k=>d.delete(k)};
  const db={doc:k=>k,collection:c=>({doc:()=>c+'/'+(++n),where:(f,_,v)=>({c,f,v})}),runTransaction:f=>f(t)};
  return {d,ops:require('../functions/ops')(db,(c,m)=>{throw Object.assign(new Error(m),{code:c})})};
}
test('payout cannot exceed balance or repeat a reference',async()=>{
  const {ops}=setup(),pay=(amount,reference)=>ops.recordPayout('boss',{sellerUid:'s',amount,reference});
  await assert.rejects(pay(91,'r1'),{code:'failed-precondition'});
  await pay(50,'r1');
  await assert.rejects(pay(10,'r1'),{code:'already-exists'});
  await assert.rejects(pay(41,'r2'),{code:'failed-precondition'});
  await assert.rejects(pay('1e2','r3'),{code:'invalid-argument'});
  await assert.rejects(pay('10.005','r4'),{code:'invalid-argument'});
  await pay('10.55','r5');
});
test('only the buyer can request; approval revokes access and keeps history',async()=>{
  const {d,ops}=setup();
  await assert.rejects(ops.requestRefund('x',{orderId:'a',reason:'broken'}),{code:'failed-precondition'});
  await ops.requestRefund('u',{orderId:'a',reason:'broken'});
  await assert.rejects(ops.resolveRefund('boss',{orderId:'a',approve:true,text:'refund done',references:['ref1']}),{code:'invalid-argument'});
  await ops.resolveRefund('boss',{orderId:'a',approve:true,text:'refund done',references:['ref1','ref2']});
  assert.ok(!d.has('purchases/u_p'));assert.equal(d.get('orders/a').status,'refunded');assert.equal(d.get('refunds/a').purchase.fee,10);assert.deepEqual(d.get('refunds/a').paymentIds,['T','T2']);assert.deepEqual(d.get('refunds/a').refundReferences,['ref1','ref2']);
});

test('founder product edits are validated and audited',async()=>{
  const {d,ops}=setup();
  d.set('products/p',{name:'Old',seller:'Shop',cat:'UI',desc:'old',price:10,status:'live'});
  await ops.adminSetProduct('boss',{productId:'p',patch:{name:'New',price:20}});
  assert.equal(d.get('products/p').name,'New');
  assert.ok([...d.values()].some(x=>x.action==='product_updated'));
  await assert.rejects(ops.adminSetProduct('boss',{productId:'p',patch:{price:-1}}),{code:'invalid-argument'});
  await assert.rejects(ops.adminSetProduct('boss',{productId:'p',patch:{status:'live'}}),{code:'failed-precondition'});
  d.set('products/p',{...d.get('products/p'),assetValidation:'passed'});
  await ops.adminSetProduct('boss',{productId:'p',patch:{status:'live'}});
  assert.equal(d.get('products/p').status,'live');
});
test('seller invite, suspension and reinstatement are audited',async()=>{
  const {d,ops}=setup();
  await ops.adminSetSellerStatus('boss',{email:'seller@example.com',status:'active'});
  assert.equal(d.get('sellers/seller@example.com').status,'active');
  await ops.adminSetSellerStatus('boss',{email:'seller@example.com',status:'suspended'});
  assert.equal(d.get('sellers/seller@example.com').status,'suspended');
  await ops.adminSetSellerStatus('boss',{email:'seller@example.com',status:'active'});
  assert.equal(d.get('sellers/seller@example.com').status,'active');
  assert.ok([...d.values()].some(x=>x.action==='seller_suspended'));
  assert.ok([...d.values()].some(x=>x.action==='seller_reinstated'));
});
