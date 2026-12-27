const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const {setGlobalOptions}=require('firebase-functions/v2');
const {defineSecret}=require('firebase-functions/params');
const admin=require('firebase-admin'),Razorpay=require('razorpay'),crypto=require('crypto');
admin.initializeApp();const db=admin.firestore();
setGlobalOptions({maxInstances:5}); // caps runaway cost
const OWNER='prototypeofficial12ka4@gmail.com',FEE=0.10;
const ID=defineSecret('RZP_KEY_ID'),KEY=defineSecret('RZP_KEY_SECRET'),HOOK=defineSecret('RZP_WEBHOOK_SECRET');
const fail=(c,m)=>{throw new HttpsError(c,m)};
const sign=(s,d)=>crypto.createHmac('sha256',s).update(d).digest('hex');
const same=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const str=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?v:fail('invalid-argument','Bad request');
const razorpay=()=>new Razorpay({key_id:ID.value(),key_secret:KEY.value()});
const product=async id=>(await db.doc('products/'+str(id)).get()).data()||fail('not-found','Product not found');
const owns=async(uid,productId)=>(await db.doc(`purchases/${uid}_${productId}`).get()).exists;
// A lifetime pass (any purchased product in the Lifetime category) covers every official product.
async function hasPass(uid){
  const mine=await db.collection('purchases').where('uid','==',uid).get();
  for(const d of mine.docs)if((await db.doc('products/'+d.data().productId).get()).data()?.cat==='Lifetime')return true;
  return false;
}
// Removing someone from the sellers list also stops new sales of their products.
async function approved(p){
  if(p.official)return true;
  const email=(await admin.auth().getUser(p.sellerUid).catch(e=>{console.error('Seller lookup failed',e);return null}))?.email;
  return !!email&&(await db.doc('sellers/'+email.toLowerCase()).get()).exists;
}
// The Razorpay order itself must show the full expected amount as paid.
const paidInFull=(rz,o)=>!!rz&&rz.status==='paid'&&rz.currency==='INR'&&rz.amount===o.amount*100&&rz.amount_paid===o.amount*100;
// Safe to run any number of times for the same order (browser callback + webhook retries).
async function grant(orderId,paymentId){
  const orderRef=db.doc('orders/'+orderId);
  await db.runTransaction(async t=>{
    const o=(await t.get(orderRef)).data();if(!o)return;
    const ref=db.doc(`purchases/${o.uid}_${o.productId}`),had=(await t.get(ref)).data();
    if(had){
      // A second paid order for something already owned: keep the first record, flag this one for refund.
      if(had.orderId!==orderId)t.update(orderRef,{status:'duplicate',paymentId});
      return;
    }
    if(o.status==='paid')return; // purchase was removed on purpose (e.g. refund): do not restore it
    t.set(ref,{uid:o.uid,productId:o.productId,name:o.name,cat:o.cat||'',amount:o.amount,sellerUid:o.sellerUid,official:o.official,
      orderId,paymentId,fee:o.official?o.amount:Math.round(o.amount*FEE*100)/100,createdAt:Date.now()});
    t.update(orderRef,{status:'paid',paymentId});
  });
}
exports.createOrder=onCall({secrets:[ID,KEY]},async({auth,data})=>{
  if(!auth)fail('unauthenticated','Sign in first');
  const id=str(data?.productId),p=await product(id);
  if(p.status!=='live'||!Number.isInteger(p.price)||p.price<1)fail('failed-precondition','Not for sale');
  if(!await approved(p))fail('failed-precondition','Not for sale');
  if(p.sellerUid===auth.uid)fail('failed-precondition','This is your own product');
  if(await owns(auth.uid,id))fail('already-exists','You already own this');
  if(p.official&&await hasPass(auth.uid))fail('already-exists','Your lifetime pass already includes this');
  let o;
  try{o=await razorpay().orders.create({amount:p.price*100,currency:'INR',notes:{uid:auth.uid,productId:id}})}
  catch(e){console.error('Razorpay order failed',e);fail('unavailable','Could not start checkout. Please try again.')}
  await db.doc('orders/'+o.id).set({uid:auth.uid,productId:id,name:p.name,cat:p.cat,amount:p.price,sellerUid:p.sellerUid,official:p.official===true,status:'created',createdAt:Date.now()});
  return {orderId:o.id,key:ID.value()};
});
exports.verifyPayment=onCall({secrets:[ID,KEY]},async({auth,data})=>{
  if(!auth)fail('unauthenticated','Sign in first');
  const orderId=str(data?.razorpay_order_id),paymentId=str(data?.razorpay_payment_id);
  if(!same(sign(KEY.value(),orderId+'|'+paymentId),data.razorpay_signature))fail('permission-denied','Payment not verified');
  const o=(await db.doc('orders/'+orderId).get()).data();
  if(!o||o.uid!==auth.uid)fail('permission-denied','This order is not yours');
  let pay,rz;
  try{const r=razorpay();[pay,rz]=await Promise.all([r.payments.fetch(paymentId),r.orders.fetch(orderId)])}
  catch(e){console.error('Razorpay lookup failed',e);fail('unavailable','Could not confirm the payment yet')}
  if(pay.order_id!==orderId||pay.status!=='captured'||!paidInFull(rz,o))fail('failed-precondition','Payment is not complete yet');
  await grant(orderId,paymentId);return {ok:true};
});
exports.razorpayWebhook=onRequest({secrets:[HOOK]},async(req,res)=>{
  if(!req.rawBody||!same(sign(HOOK.value(),req.rawBody),req.get('x-razorpay-signature')))return res.status(400).end();
  if(req.body.event==='order.paid'){
    const rz=req.body.payload?.order?.entity,pay=req.body.payload?.payment?.entity;
    const o=rz?.id&&(await db.doc('orders/'+rz.id).get()).data();
    if(o){
      if(paidInFull(rz,o)&&pay?.id)await grant(rz.id,pay.id);
      else console.error('order.paid does not match our order, nothing unlocked',rz.id);
    }
  }
  res.end();
});
exports.getDownload=onCall(async({auth,data})=>{
  const id=str(data?.productId),p=await product(id),uid=auth?.uid;
  let ok=(p.status==='live'&&p.price===0)||(!!uid&&uid===p.sellerUid)||(auth?.token.email===OWNER&&auth.token.email_verified===true);
  if(!ok&&uid)ok=await owns(uid,id)||(p.official===true&&await hasPass(uid));
  if(!ok)fail('permission-denied','Buy this product first');
  const file=admin.storage().bucket().file(p.path);
  if(!(await file.exists())[0])fail('not-found','The file for this product is missing. Please contact support.');
  // Always force a download, keeping the original file name.
  const [meta]=await file.getMetadata(),name=/filename="([\w.-]+)"/.exec(meta.contentDisposition||'')?.[1]||id;
  const [url]=await file.getSignedUrl({action:'read',expires:Date.now()+600000,responseDisposition:`attachment; filename="${name}"`});
  return {url};
});
