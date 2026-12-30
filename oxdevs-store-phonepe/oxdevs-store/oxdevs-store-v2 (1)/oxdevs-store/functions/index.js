const {onCall,onRequest,HttpsError}=require('firebase-functions/v2/https');
const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const {setGlobalOptions}=require('firebase-functions/v2');
const {defineSecret}=require('firebase-functions/params');
const admin=require('firebase-admin'),crypto=require('crypto');
const phonepe=require('./payments/phonepe'),{settle}=require('./payments/core'),uploads=require('./uploads');
admin.initializeApp();const db=admin.firestore();
setGlobalOptions({maxInstances:5,enforceAppCheck:process.env.ENFORCE_APP_CHECK==='true'}); // enable App Check only after the frontend provider is configured
const OWNER='prototypeofficial12ka4@gmail.com',FEE=0.10;
const SECRETS=['ID','SECRET','VERSION'].map(n=>defineSecret('PHONEPE_CLIENT_'+n));
const HOOKS=['USER','PASS'].map(n=>defineSecret('PHONEPE_WEBHOOK_'+n));
const creds=()=>{const [id,secret,version]=SECRETS.map(x=>x.value());return {id,secret,version}};
const fail=(c,m)=>{throw new HttpsError(c,m)};
const str=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?v:fail('invalid-argument','Bad request');
const product=async id=>(await db.doc('products/'+str(id)).get()).data()||fail('not-found','Product not found');
const owns=async(uid,productId)=>(await db.doc(`purchases/${uid}_${productId}`).get()).exists;
// A lifetime pass (any purchased product in the Lifetime category) covers every official product.
async function hasPass(uid){
  const mine=await db.collection('purchases').where('uid','==',uid).get();
  for(const d of mine.docs){
    const purchase=d.data();
    if(purchase.cat==='Lifetime')return true;
    // Legacy purchases may predate the category snapshot; retain their existing entitlement.
    if(!purchase.cat&&(await db.doc('products/'+purchase.productId).get()).data()?.cat==='Lifetime')return true;
  }
  return false;
}
// Removing someone from the sellers list also stops new sales of their products.
async function approved(p){
  if(p.official)return true;
  const email=(await admin.auth().getUser(p.sellerUid).catch(e=>{console.error('Seller lookup failed',e);return null}))?.email;
  const seller= email?(await db.doc('sellers/'+email.toLowerCase()).get()).data():null;
  return !!seller&&seller.status!=='suspended';
}
exports.createOrder=onCall({secrets:SECRETS},async({auth,data})=>{
  if(!auth)fail('unauthenticated','Sign in first');
  const id=str(data?.productId),p=await product(id);
  if(p.status!=='live'||!Number.isInteger(p.price)||p.price<1)fail('failed-precondition','Not for sale');
  if(!await approved(p))fail('failed-precondition','Not for sale');
  if(p.sellerUid===auth.uid)fail('failed-precondition','This is your own product');
  if(await owns(auth.uid,id))fail('already-exists','You already own this');
  if(p.official&&await hasPass(auth.uid))fail('already-exists','Your lifetime pass already includes this');
  const site=process.env.SITE_URL;
  if(!/^https:\/\//.test(site||''))fail('failed-precondition','Checkout is not configured');
  // At most one new checkout per user every 10 seconds.
  const limit=db.doc('limits/'+auth.uid);
  await db.runTransaction(async t=>{
    if(Date.now()-((await t.get(limit)).data()?.at||0)<10000)fail('resource-exhausted','Please wait a few seconds');
    t.set(limit,{at:Date.now()});
  });
  const orderId='ox_'+crypto.randomUUID(),ref=db.doc('orders/'+orderId);
  await ref.set({uid:auth.uid,productId:id,name:p.name,cat:p.cat,amount:p.price,currency:'INR',provider:'phonepe',sellerUid:p.sellerUid,official:p.official===true,status:'created',createdAt:Date.now()});
  try{
    const r=await phonepe.create(creds(),orderId,p.price,site+'/?order='+orderId);
    await ref.update({providerOrderId:r.orderId,status:'pending'});
    return {orderId,redirectUrl:r.redirectUrl};
  }catch(e){console.error('PhonePe create failed',e);fail('unavailable','Could not start checkout. Please try again.')}
});
// Access is decided only by PhonePe's status API, never by the redirect or webhook body.
async function confirm(orderId){
  return settle(db,orderId,await phonepe.status(creds(),orderId));
}
exports.verifyPayment=onCall({secrets:SECRETS},async({auth,data})=>{
  if(!auth)fail('unauthenticated','Sign in first');
  const orderId=str(data?.orderId),o=(await db.doc('orders/'+orderId).get()).data();
  if(!o||o.uid!==auth.uid)fail('permission-denied','This order is not yours');
  try{return {status:await confirm(orderId)}}
  catch(e){console.error('PhonePe status failed',e);fail('unavailable','Could not confirm the payment yet')}
});
// Acknowledge valid webhooks after durably queuing them; do not wait for PhonePe's status API.
exports.phonepeWebhook=onRequest({secrets:[...SECRETS,...HOOKS]},async(req,res)=>{
  if(req.method!=='POST'||!phonepe.validHook(...HOOKS.map(x=>x.value()),req.get('authorization')))return res.status(401).end();
  const id=req.body?.payload?.merchantOrderId;
  if(typeof id!=='string'||!/^ox_[\w-]{1,60}$/.test(id))return res.status(400).end();
  try{
    if(!(await db.doc('orders/'+id).get()).exists)return res.status(404).end();
    const eventId=crypto.createHash('sha256').update(JSON.stringify(req.body)).digest('hex');
    const eventRef=db.doc('phonepeWebhookEvents/'+eventId);
    try{
      await eventRef.create({merchantOrderId:id,receivedAt:Date.now(),state:'queued'});
    }catch(e){
      // PhonePe may retry the same payload; acknowledge an already-queued event.
      if(e.code===6||e.code==='already-exists')return res.status(200).end();
      throw e;
    }
    return res.status(200).end();
  }catch(e){console.error('Webhook queue failed',e);return res.status(500).end()}
});
exports.processPhonepeWebhook=onDocumentCreated({document:'phonepeWebhookEvents/{eventId}',retry:true},async event=>{
  const ref=event.data.ref,data=event.data.data();
  try{
    await confirm(data.merchantOrderId);
    await ref.update({state:'processed',processedAt:Date.now()});
  }catch(e){
    console.error('Queued webhook processing failed',e);
    await ref.update({state:'failed',lastError:String(e.message||e).slice(0,300),failedAt:Date.now()});
    throw e;
  }
});

async function readPrefix(file){const [bytes]=await file.download({start:0,end:8191});return bytes}
exports.validateProductAsset=onDocumentCreated({document:'products/{productId}',retry:true},async event=>{
  const p=event.data.data(),productId=event.params.productId;
  if(!p||p.assetValidation)return;
  const reject=reason=>event.data.ref.update({status:'hidden',assetValidation:'rejected',assetValidationReason:String(reason).slice(0,240),validatedAt:Date.now()});
  try{
    if(typeof p.sellerUid!=='string'||p.path!==`files/${p.sellerUid}/${productId}`)throw new Error('Asset path does not match product owner and ID');
    const bucket=admin.storage().bucket(),asset=bucket.file(p.path),[meta]=await asset.getMetadata();
    const size=Number(meta.size),filename=uploads.filenameFromDisposition(meta.contentDisposition),extension=filename?.split('.').pop().toLowerCase();
    if(!Number.isFinite(size)||size<=0||size>=200*1024*1024||!uploads.ASSET_TYPES.has(extension))throw new Error('Asset type or size is not allowed');
    if(!uploads.validAsset(extension,await readPrefix(asset)))throw new Error('Asset file signature does not match its extension');
    const coverPath=`covers/${p.sellerUid}/${productId}`,coverUrl=new URL(p.cover);
    const objectPath=decodeURIComponent((coverUrl.pathname.split('/o/')[1]||''));
    if(coverUrl.hostname!=='firebasestorage.googleapis.com'||objectPath!==coverPath)throw new Error('Cover URL does not match the product cover object');
    const cover=bucket.file(coverPath),[coverMeta]=await cover.getMetadata(),coverSize=Number(coverMeta.size);
    if(!Number.isFinite(coverSize)||coverSize<=0||coverSize>=5*1024*1024||!/^image\/(png|jpeg|webp|gif)$/.test(coverMeta.contentType||''))throw new Error('Cover type or size is not allowed');
    if(!uploads.validImage(await readPrefix(cover)))throw new Error('Cover file signature does not match its image type');
    await event.data.ref.update({assetValidation:'passed',validatedAt:Date.now(),assetValidationReason:admin.firestore.FieldValue.delete()});
  }catch(e){
    console.error('Product asset validation rejected',productId,e);
    await reject(e.message||'Asset validation failed');
  }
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

const ops=require('./ops')(db,fail);
for(const name of ['requestRefund','resolveRefund','recordPayout','adminSetProduct','adminSetSellerStatus'])exports[name]=onCall(async({auth,data})=>{
  if(!auth)fail('unauthenticated','Sign in first');
  if(name!=='requestRefund'&&!(auth.token.email===OWNER&&auth.token.email_verified===true))fail('permission-denied','Founder only');
  await ops[name](name==='requestRefund'?auth.uid:auth.token.email,data);
  return {ok:true};
});
