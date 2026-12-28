const crypto=require('crypto'),phonepe=require('./lib/phonepe'),{settle}=require('./lib/core');
const OWNERS=['prototypeofficial12ka4@gmail.com','oxdevsteam@gmail.com'],SENDER=OWNERS[1],env=process.env;
const isOwner=u=>!!u&&u.email_verified===true&&OWNERS.includes(u.email);
const validEmail=e=>typeof e==='string'&&e.length<=254&&/^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[A-Za-z]{2,}$/.test(e);
const fail=(m,c=400)=>{throw Object.assign(new Error(m),{code:c,safe:true})};
const ident=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?v:fail('Bad request');
let admin;
function fb(){if(!admin){admin=require('firebase-admin');admin.initializeApp({credential:admin.credential.cert({projectId:env.FIREBASE_PROJECT_ID,clientEmail:env.FIREBASE_CLIENT_EMAIL,privateKey:(env.FIREBASE_PRIVATE_KEY||'').replace(/\\n/g,'\n')})})}return admin}
const creds=()=>({id:env.PHONEPE_CLIENT_ID,secret:env.PHONEPE_CLIENT_SECRET,version:env.PHONEPE_CLIENT_VERSION});
const ready=()=>['PHONEPE_CLIENT_ID','PHONEPE_CLIENT_SECRET','PHONEPE_CLIENT_VERSION','PHONEPE_WEBHOOK_USER','PHONEPE_WEBHOOK_PASS','GMAIL_CLIENT_ID','GMAIL_CLIENT_SECRET','GMAIL_REFRESH_TOKEN','SITE_URL'].every(k=>env[k]);
async function send(to,subject,text){
  const post=async(url,init)=>{const r=await fetch(url,{method:'POST',signal:AbortSignal.timeout(8000),...init});if(!r.ok)throw new Error('Gmail HTTP '+r.status);return r.json()};
  const {access_token}=await post('https://oauth2.googleapis.com/token',{body:new URLSearchParams({client_id:env.GMAIL_CLIENT_ID,client_secret:env.GMAIL_CLIENT_SECRET,refresh_token:env.GMAIL_REFRESH_TOKEN,grant_type:'refresh_token'})});
  const raw=Buffer.from(`From: OX DEVS <${SENDER}>\r\nTo: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}`).toString('base64url');
  await post('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},body:JSON.stringify({raw})});
}
// Each message is claimed on the order first, so retries never send it twice.
async function once(db,ref,key,job){
  const field='mail_'+key;
  const mine=await db.runTransaction(async t=>{const o=(await t.get(ref)).data();if(o[field]==='sent'||(o[field]&&Date.now()-o[field]<120000))return false;t.update(ref,{[field]:Date.now()});return true});
  if(!mine)return;
  try{await job();await ref.update({[field]:'sent'})}catch(e){console.error('Email failed',key,ref.id,e.message);await ref.update({[field]:null})}
}
async function notifyPaid(db,id){
  const ref=db.doc('orders/'+id),o=(await ref.get()).data();if(o?.status!=='paid')return;
  const info=`Order ID: ${id}\nProduct: ${o.name}\nAmount: INR ${o.amount}\nBuyer email: ${o.email}`;
  await Promise.all([
    once(db,ref,'buyer',()=>send(o.email,`OX DEVS order confirmed (${id})`,`OX DEVS\n\nYour payment is confirmed.\n\n${info}\n\nYour file will be emailed within 24 hours.\nSupport: ${SENDER}`)),
    ...OWNERS.map((to,i)=>once(db,ref,'owner'+i,()=>send(to,`New OX DEVS order (${id})`,`${info}\nBuyer name: ${o.buyerName||'Not given'}\nPayment reference: ${o.paymentId}\nOrder date: ${new Date(o.createdAt).toISOString()}\nDelivery status: ${o.delivery}`)))]);
}
async function confirm(db,id){const ref=db.doc('orders/'+id),was=(await ref.get()).data();const r=await settle(db,id,await phonepe.status(creds(),id));
  if(was&&was.status!=='paid'&&was.delivery==='cancelled'&&(await ref.get()).data().status==='paid')await ref.update({delivery:'pending'});
  if(r==='failed'&&was)await db.doc(`limits/${was.uid}_${was.productId}`).delete();await notifyPaid(db,id);return r}
exports.handler=async event=>{
  const reply=(code,body)=>({statusCode:code,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(body)});
  try{
    if(event.httpMethod!=='POST')fail('POST only',405);
    let body;try{body=JSON.parse(event.body||'{}')||{}}catch{fail('Bad request')}
    const h=event.headers.authorization||'',action=event.queryStringParameters?.action;
    if(action==='webhook'){
      if(!phonepe.validHook(env.PHONEPE_WEBHOOK_USER,env.PHONEPE_WEBHOOK_PASS,h))fail('Unauthorized',401);
      const id=body.payload?.merchantOrderId;
      if(!String(body.event||'').startsWith('pg.refund.')&&/^ox_[\w-]{1,60}$/.test(id)){const db=fb().firestore();if((await db.doc('orders/'+id).get()).exists)await confirm(db,id)}
      return reply(200,{});
    }
    const user=await fb().auth().verifyIdToken(h.replace(/^Bearer /,''),true).catch(()=>fail('Sign in again',401)),db=fb().firestore();
    if(action==='create'){
      const email=String(body.email||'').trim();if(!validEmail(email))fail('Enter a valid email address');
      if(!ready())fail('Payments are not available yet',503);
      const pid=ident(body.productId),p=(await db.doc('products/'+pid).get()).data();
      if(!p||p.status!=='live'||!Number.isInteger(p.price)||p.price<1)fail('This product is not for sale');
      if((await db.doc(`purchases/${user.uid}_${pid}`).get()).exists)fail('You already bought this. Contact support if it has not arrived.',409);
      const id='ox_'+crypto.randomUUID(),lock=db.doc(`limits/${user.uid}_${pid}`);
      const old=await db.runTransaction(async t=>{const l=(await t.get(lock)).data();if(l&&Date.now()-l.at<900000&&l.email===email&&l.amount===p.price)return l;t.set(lock,{at:Date.now(),email,amount:p.price});return null});
      if(old){if(old.url)return reply(200,{url:old.url});fail('Checkout is starting. Try again shortly.',429)}
      try{
        const ref=db.doc('orders/'+id);
        await ref.set({uid:user.uid,buyerName:user.name||'',email,productId:pid,name:p.name,cat:p.cat,amount:p.price,currency:'INR',official:true,sellerUid:'ox',status:'created',delivery:'pending',createdAt:Date.now()});
        const r=await phonepe.create(creds(),id,p.price,env.SITE_URL+'/?order='+id);
        await ref.update({providerOrderId:r.orderId,status:'pending'});await lock.update({url:r.redirectUrl});
        return reply(200,{url:r.redirectUrl});
      }catch(e){await lock.delete();throw e}
    }
    if(action==='verify'){
      const id=ident(body.orderId),o=(await db.doc('orders/'+id).get()).data();
      if(o?.uid!==user.uid)fail('This order is not yours',403);
      return reply(200,{status:await confirm(db,id)});
    }
    if(action==='resend'){
      if(!isOwner(user))fail('Founder only',403);
      const id=ident(body.orderId);await notifyPaid(db,id);
      const o=(await db.doc('orders/'+id).get()).data()||fail('Order not found',404);
      return reply(200,{sent:['buyer','owner0','owner1'].every(k=>o['mail_'+k]==='sent')});
    }
    if(action==='delivery'){
      if(!isOwner(user))fail('Founder only',403);
      const id=ident(body.orderId),to=body.delivery,ref=db.doc('orders/'+id);
      if(!['pending','processing','delivered','cancelled'].includes(to))fail('Bad status');
      await db.runTransaction(async t=>{const o=(await t.get(ref)).data();if(!o)fail('Order not found',404);
        if(to!=='cancelled'&&o.status!=='paid')fail('Payment is not verified');
        if(o.delivery==='delivered'&&to!=='delivered')fail('Already delivered');
        t.update(ref,{delivery:to,updatedAt:Date.now(),updatedBy:user.email,...(to==='delivered'&&!o.deliveredAt?{deliveredAt:Date.now()}:{})})});
      if(to==='cancelled'){const o=(await ref.get()).data(),p=db.doc(`purchases/${o.uid}_${o.productId}`);if((await p.get()).data()?.orderId===id)await p.delete();await db.doc(`limits/${o.uid}_${o.productId}`).delete()}
      if(to==='delivered')await once(db,ref,'delivery',async()=>{const o=(await ref.get()).data();await send(o.email,`OX DEVS order delivered (${id})`,`Your file for ${o.name} has been sent from ${SENDER}. Check your inbox and spam folder.\nOrder ID: ${id}`)});
      return reply(200,{mail:(await ref.get()).data().mail_delivery||null});
    }
    fail('Unknown action',404);
  }catch(e){if(!e.safe)console.error(e);return reply(e.safe?e.code:500,{error:e.safe?e.message:'Something went wrong. Please try again.'})}
};
Object.assign(exports,{isOwner,validEmail});
