const crypto=require('crypto'),phonepe=require('./lib/phonepe'),{settle}=require('./lib/core');
const OWNERS=['prototypeofficial12ka4@gmail.com','oxdevsteam@gmail.com'],SENDER=OWNERS[1],env=process.env;
const isOwner=u=>!!u&&u.email_verified===true&&OWNERS.includes(u.email);
const validEmail=e=>typeof e==='string'&&e.length<=254&&/^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[A-Za-z]{2,}$/.test(e);
const fail=(m,c=400)=>{throw Object.assign(new Error(m),{code:c,safe:true})};
const ident=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?v:fail('Bad request');
let services;
function fb(){
  if(!services){
    const {initializeApp,cert}=require('firebase-admin/app'),{getFirestore}=require('firebase-admin/firestore'),{getAuth}=require('firebase-admin/auth');
    initializeApp({credential:cert({projectId:env.FIREBASE_PROJECT_ID,clientEmail:env.FIREBASE_CLIENT_EMAIL,privateKey:(env.FIREBASE_PRIVATE_KEY||'').replace(/\\n/g,'\n')})});
    services={db:getFirestore(),auth:getAuth()};
  }
  return services;
}
const creds=()=>({id:env.PHONEPE_CLIENT_ID,secret:env.PHONEPE_CLIENT_SECRET,version:env.PHONEPE_CLIENT_VERSION});
const ready=()=>['PHONEPE_CLIENT_ID','PHONEPE_CLIENT_SECRET','PHONEPE_CLIENT_VERSION','PHONEPE_WEBHOOK_USER','PHONEPE_WEBHOOK_PASS','GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN','SITE_URL'].every(k=>env[k]);
async function send(to,subject,text){
  const post=async(url,init)=>{const r=await fetch(url,{method:'POST',signal:AbortSignal.timeout(8000),...init});if(!r.ok)throw Object.assign(new Error('Gmail HTTP '+r.status),{definite:r.status<500});return r.json()};
  let access_token;
  try{({access_token}=await post('https://oauth2.googleapis.com/token',{body:new URLSearchParams({client_id:env.GMAIL_CLIENT_ID,client_secret:env.GMAIL_CLIENT_SECRET,refresh_token:env.GMAIL_REFRESH_TOKEN,grant_type:'refresh_token'})}))}
  catch(e){throw Object.assign(e,{definite:true})} // nothing was sent
  const raw=Buffer.from(`From: OX DEVS <${SENDER}>\r\nTo: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}`).toString('base64url');
  await post('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},body:JSON.stringify({raw})});
}
// mail_<key> on the order: 'sent', 'failed' (not sent), 'unknown' (may have been sent)
// or a timestamp while sending. Each message is claimed first, so parallel calls send it once.
// 'unknown' and abandoned claims are only retried when a founder explicitly forces it.
async function once(db,ref,key,job,force){
  const field='mail_'+key;
  const mine=await db.runTransaction(async t=>{
    const v=(await t.get(ref)).data()[field];
    if(v==='sent'||(typeof v==='number'&&Date.now()-v<120000))return false;
    if(!force&&(v==='unknown'||typeof v==='number'))return false;
    t.update(ref,{[field]:Date.now()});return true});
  if(!mine)return;
  try{await job()}catch(e){
    console.error('Email failed',key,ref.id,e.message);
    await ref.update({[field]:e.definite?'failed':'unknown',['mailError_'+key]:String(e.message).slice(0,200)});return;
  }
  // If this write fails the claim stays, so the email is not sent again automatically.
  await ref.update({[field]:'sent',['mailError_'+key]:null});
}
async function notifyPaid(db,id,force){
  const ref=db.doc('orders/'+id),o=(await ref.get()).data();if(o?.status!=='paid')return;
  const info=`Order ID: ${id}\nProduct: ${o.name}\nAmount: INR ${o.amount}\nBuyer email: ${o.email}`;
  await Promise.all([
    once(db,ref,'buyer',()=>send(o.email,`OX DEVS order confirmed (${id})`,`OX DEVS\n\nYour payment is confirmed.\n\n${info}\n\nYour file will be emailed within 24 hours.\nSupport: ${SENDER}`),force),
    ...OWNERS.map((to,i)=>once(db,ref,'owner'+i,()=>send(to,`New OX DEVS order (${id})`,`${info}\nBuyer name: ${o.buyerName||'Not given'}\nPayment reference: ${o.paymentId}\nOrder date: ${new Date(o.createdAt).toISOString()}\nDelivery status: ${o.delivery}`),force))]);
}
async function notifyDelivered(db,id,force){
  const ref=db.doc('orders/'+id),o=(await ref.get()).data();if(o?.delivery!=='delivered')return;
  await once(db,ref,'delivery',()=>send(o.email,`OX DEVS order delivered (${id})`,`Your file for ${o.name} has been sent from ${SENDER}. Check your inbox and spam folder.\nOrder ID: ${id}`),force);
}
async function releaseCheckoutLock(db,o,id){
  if(!o?.uid||!o?.productId)return;
  const lock=db.doc(`limits/${o.uid}_${o.productId}`);
  await db.runTransaction(async t=>{
    const current=(await t.get(lock)).data();
    if(current?.orderId===id)t.delete(lock);
  });
}
async function recoverLegacyCheckoutLock(db,lockRef,lock,uid,pid){
  // Previous releases wrote locks without orderId. Never discard a recent lock.
  if(!lock||lock.orderId)return lock;
  if(!Number.isFinite(lock.at)||Date.now()-lock.at<900000)
    fail('A previous checkout is still being checked. Please wait before trying again.',409);
  const snapshot=await db.collection('orders').where('uid','==',uid).get();
  const candidates=snapshot.docs.filter(d=>{
    const o=d.data();return o.productId===pid&&['created','pending','paid'].includes(o.status);
  });
  for(const doc of candidates){
    const o=doc.data();
    if(o.status==='paid'||(await db.doc(`purchases/${uid}_${pid}`).get()).exists)
      fail('You already have a completed purchase for this product. Contact support if it has not arrived.',409);
    if(!o.providerOrderId)
      fail('An older order needs manual payment review before another checkout can start.',409);
    const state=await confirm(db,doc.id);
    if(state!=='failed')
      fail('An older checkout has not been confirmed as failed. Do not pay again yet; contact support if it remains stuck.',409);
  }
  await db.runTransaction(async tx=>{
    const current=(await tx.get(lockRef)).data();
    if(current&&!current.orderId&&current.at===lock.at)tx.delete(lockRef);
  });
  return (await lockRef.get()).data();
}
async function confirm(db,id){
  const ref=db.doc('orders/'+id),was=(await ref.get()).data();
  const r=await settle(db,id,await phonepe.status(creds(),id));
  const after=(await ref.get()).data();
  if(was&&was.status!=='paid'&&was.delivery==='cancelled'&&after?.status==='paid')await ref.update({delivery:'pending'});
  if(after?.status==='failed')await releaseCheckoutLock(db,after,id);
  await notifyPaid(db,id);return r;
}
exports.handler=async event=>{
  const reply=(code,body)=>({statusCode:code,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(body)});
  try{
    if(event.httpMethod!=='POST')fail('POST only',405);
    let body;try{body=JSON.parse(event.body||'{}')||{}}catch{fail('Bad request')}
    const h=event.headers.authorization||'',action=event.queryStringParameters?.action;
    if(action==='webhook'){
      if(!phonepe.validHook(env.PHONEPE_WEBHOOK_USER,env.PHONEPE_WEBHOOK_PASS,h))fail('Unauthorized',401);
      const id=body.payload?.merchantOrderId;
      if(!String(body.event||'').startsWith('pg.refund.')&&/^ox_[\w-]{1,60}$/.test(id)){const db=fb().db;if((await db.doc('orders/'+id).get()).exists)await confirm(db,id)}
      return reply(200,{});
    }
    const user=await fb().auth.verifyIdToken(h.replace(/^Bearer /,''),true).catch(()=>fail('Sign in again',401)),db=fb().db;
    if(action==='create'){
      const email=String(body.email||'').trim();if(!validEmail(email))fail('Enter a valid email address');
      if(!ready())fail('Payments are not available yet',503);
      const pid=ident(body.productId),p=(await db.doc('products/'+pid).get()).data();
      if(!p||p.status!=='live'||!Number.isInteger(p.price)||p.price<1)fail('This product is not for sale');
      if((await db.doc(`purchases/${user.uid}_${pid}`).get()).exists)fail('You already bought this. Contact support if it has not arrived.',409);
      let id='ox_'+crypto.randomUUID(),amount=p.price,resume=false;
      const lock=db.doc(`limits/${user.uid}_${pid}`);
      let active=(await lock.get()).data();
      if(active&&!active.orderId)active=await recoverLegacyCheckoutLock(db,lock,active,user.uid,pid);
      if(active?.orderId){
        const priorRef=db.doc('orders/'+active.orderId),prior=(await priorRef.get()).data();
        // Another request may still be talking to PhonePe.
        if(!active.url&&Date.now()-active.at<120000&&(!prior||prior.status==='created'))
          fail('A checkout is already starting. Please wait two minutes and try again.',409);
        let priorStatus='missing';
        if(prior){
          try{priorStatus=await confirm(db,active.orderId)}
          catch(e){
            // Only an order PhonePe says it never received can be sent again. Anything else stays locked.
            if(!phonepe.isUnknownOrder(e)||prior.providerOrderId){
              console.error('Checkout status is unresolved',active.orderId,e.message);
              fail('We cannot confirm your earlier checkout yet. Do not pay again; try later or contact support.',409);
            }
            priorStatus='unknown-order';
          }
        }
        active=(await lock.get()).data();
        if(['paid','duplicate','duplicate_payments'].includes(priorStatus)||
           (await db.doc(`purchases/${user.uid}_${pid}`).get()).exists)
          fail('You already have a completed purchase for this product. Contact support if it has not arrived.',409);
        if(active&&['missing','unknown-order'].includes(priorStatus)){
          // Re-send under the SAME merchant order ID, so there is never a second payable order.
          if(active.email!==email)fail('Use the same email address as your earlier attempt, or contact support.',409);
          id=active.orderId;amount=active.amount;resume=true;
        }else if(active){
          if(active.email===email&&active.amount===p.price&&active.url)return reply(200,{url:active.url});
          fail('A checkout for this product is already in progress. Complete it, or try again after it expires (about 20 minutes).',409);
        }
      }
      if(active&&!resume)fail('A checkout for this product is already in progress. Please return to it or contact support.',409);
      const claimed=await db.runTransaction(async t=>{
        const current=(await t.get(lock)).data();
        if(resume?current?.orderId!==id||current.at!==active.at:!!current)return false;
        t.set(lock,{at:Date.now(),email,amount,state:'creating',orderId:id});
        return true;
      });
      if(!claimed)fail('A checkout for this product is already starting. Please try again shortly.',409);
      const ref=db.doc('orders/'+id);
      try{
        if(!(await ref.get()).exists)await ref.set({uid:user.uid,buyerName:user.name||'',email,productId:pid,name:p.name,cat:p.cat,amount,currency:'INR',official:true,sellerUid:'ox',status:'created',delivery:'pending',createdAt:Date.now()});
        const r=await phonepe.create(creds(),id,amount,env.SITE_URL+'/?order='+id);
        await ref.update({providerOrderId:r.orderId,status:'pending'});
        await lock.update({url:r.redirectUrl,state:'pending'});
        return reply(200,{url:r.redirectUrl});
      }catch(e){
        // A timeout can happen after PhonePe has accepted the order. Never label it failed
        // or release its lock until the merchant-order status endpoint confirms FAILED.
        if((await ref.get()).exists){
          try{await confirm(db,id)}catch(statusError){console.error('Checkout status is unresolved',id,statusError.message)}
          const current=(await ref.get()).data();
          if(current?.status!=='failed')await ref.update({checkoutError:'provider_checkout_response_unknown'});
        }else{
          await releaseCheckoutLock(db,{uid:user.uid,productId:pid},id);
        }
        throw e;
      }
    }
    if(action==='verify'){
      const id=ident(body.orderId),o=(await db.doc('orders/'+id).get()).data();
      if(o?.uid!==user.uid)fail('This order is not yours',403);
      return reply(200,{status:await confirm(db,id)});
    }
    if(action==='resend'){
      if(!isOwner(user))fail('Founder only',403);
      const id=ident(body.orderId),ref=db.doc('orders/'+id);
      if(!(await ref.get()).exists)fail('Order not found',404);
      await notifyPaid(db,id,true);await notifyDelivered(db,id,true);
      const o=(await ref.get()).data();
      const keys=[...(o.status==='paid'?['buyer','owner0','owner1']:[]),...(o.delivery==='delivered'?['delivery']:[])];
      return reply(200,{sent:keys.every(k=>o['mail_'+k]==='sent')});
    }
    if(action==='delivery'){
      if(!isOwner(user))fail('Founder only',403);
      const id=ident(body.orderId),to=body.delivery,ref=db.doc('orders/'+id);
      if(!['pending','processing','delivered','cancelled'].includes(to))fail('Bad status');
      await db.runTransaction(async t=>{const o=(await t.get(ref)).data();if(!o)fail('Order not found',404);
        if(to==='delivered'&&o.status!=='paid')fail('Payment is not verified');
        if(to==='cancelled'&&o.status!=='failed')fail('Only an order with a confirmed failed payment can be cancelled. Do not cancel pending or paid orders here.');
        if(o.delivery==='delivered'&&to!=='delivered')fail('Already delivered');
        t.update(ref,{delivery:to,updatedAt:Date.now(),updatedBy:user.email,...(to==='delivered'&&!o.deliveredAt?{deliveredAt:Date.now()}:{})})});
      await notifyDelivered(db,id);
      return reply(200,{mail:(await ref.get()).data().mail_delivery||null});
    }
    fail('Unknown action',404);
  }catch(e){if(!e.safe)console.error(e);return reply(e.safe?e.code:500,{error:e.safe?e.message:'Something went wrong. Please try again.'})}
};
Object.assign(exports,{isOwner,validEmail});
