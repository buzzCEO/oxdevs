// Refunds and payouts. Money is compared in paise; founder actions are audited transactionally.
module.exports=(db,fail)=>{
  const id=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v)?v:fail('invalid-argument','Bad request');
  const note=v=>typeof v==='string'&&v.trim()&&v.length<=500?v.trim():fail('invalid-argument','Please give a short reason or reference');
  const rupeesToPaise=v=>{
    const s=typeof v==='number'?String(v):typeof v==='string'?v.trim():'';
    if(!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,2})?$/.test(s))fail('invalid-argument','Enter an amount with no more than two decimal places');
    const [whole,fraction='']=s.split('.');
    const amount=Number(whole)*100+Number((fraction+'00').slice(0,2));
    if(!Number.isSafeInteger(amount)||amount<=0)fail('invalid-argument','Payout amount must be greater than zero');
    return amount;
  };
  const log=(t,action,target,by,extra={})=>t.set(db.collection('audit').doc(),{action,target,by,at:Date.now(),...extra});
  return {
    adminSetProduct:(by,d)=>db.runTransaction(async t=>{
      const productId=id(d?.productId),ref=db.doc('products/'+productId),p=(await t.get(ref)).data();
      if(!p)fail('not-found','Product not found');
      const patch=d.patch||{},allowed=['name','seller','cat','desc','price','status'];
      if(!patch||typeof patch!=='object'||Object.keys(patch).some(k=>!allowed.includes(k)))fail('invalid-argument','Invalid product changes');
      if(patch.status==='live'&&p.assetValidation!=='passed')fail('failed-precondition','Product files have not passed server-side validation yet');
      const next={...p,...patch};
      if(typeof next.name!=='string'||!next.name.trim()||next.name.length>60||
         typeof next.seller!=='string'||!next.seller.trim()||next.seller.length>40||
         typeof next.desc!=='string'||next.desc.length>2000||
         !['Systems','Models','VFX','Animations','UI','Bundles','Lifetime'].includes(next.cat)||
         !Number.isInteger(next.price)||next.price<0||next.price>500000||
         !['pending','live','hidden'].includes(next.status))fail('invalid-argument','Product details are invalid');
      t.update(ref,patch);
      log(t,'product_updated',productId,by,{fields:Object.keys(patch)});
    }),
    adminSetSellerStatus:(by,d)=>db.runTransaction(async t=>{
      const email=typeof d?.email==='string'?d.email.trim().toLowerCase():'';
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('invalid-argument','Invalid seller email');
      if(!['active','suspended'].includes(d.status))fail('invalid-argument','Invalid seller status');
      const ref=db.doc('sellers/'+email),old=(await t.get(ref)).data();
      if(!old&&d.status!=='active')fail('not-found','Seller invitation not found');
      t.set(ref,{...(old||{}),status:d.status,updatedAt:Date.now(),...(old?{}:{added:Date.now(),invitedBy:by})});
      log(t,!old?'seller_invited':d.status==='suspended'?'seller_suspended':'seller_reinstated',email,by);
    }),
    requestRefund:(uid,d)=>db.runTransaction(async t=>{
      const orderId=id(d?.orderId),reason=note(d.reason),ref=db.doc('refunds/'+orderId),oref=db.doc('orders/'+orderId);
      const o=(await t.get(oref)).data();
      if(!o||o.uid!==uid||!['paid','duplicate'].includes(o.status))fail('failed-precondition','This order cannot be refunded');
      if((await t.get(ref)).exists)fail('already-exists','A request already exists for this order');
      const paymentIds=[...new Set([...(Array.isArray(o.paymentIds)?o.paymentIds:[]),o.paymentId].filter(x=>typeof x==='string'&&x))];
      t.set(ref,{orderId,uid,name:o.name,amount:o.amount,paymentId:o.paymentId||null,paymentIds,reason,status:'requested',createdAt:Date.now()});
      log(t,'refund_requested',orderId,uid,{paymentCount:paymentIds.length});
    }),
    // This records a manual refund only after the account holder has refunded every listed transaction in PhonePe.
    resolveRefund:(by,d)=>db.runTransaction(async t=>{
      const orderId=id(d?.orderId),ref=db.doc('refunds/'+orderId),oref=db.doc('orders/'+orderId);
      const r=(await t.get(ref)).data(),o=(await t.get(oref)).data();
      if(!o||r?.status!=='requested')fail('failed-precondition','No open request');
      const pref=db.doc(`purchases/${o.uid}_${o.productId}`),p=(await t.get(pref)).data();
      if(d.approve!==true){const resolution=note(d.text);t.update(ref,{status:'rejected',resolution,resolvedAt:Date.now()});return log(t,'refund_rejected',orderId,by)}
      const resolution=note(d.text),mine=p?.orderId===orderId;
      const paymentIds=[...new Set((Array.isArray(r.paymentIds)?r.paymentIds:[r.paymentId]).filter(x=>typeof x==='string'&&x))];
      const refundReferences=Array.isArray(d.references)?d.references.map(x=>typeof x==='string'?x.trim():''):[];
      if(!paymentIds.length||refundReferences.length!==paymentIds.length||refundReferences.some(x=>! /^[A-Za-z0-9_-]{3,128}$/.test(x))||new Set(refundReferences).size!==refundReferences.length)
        fail('invalid-argument','Enter one unique PhonePe refund reference for every completed payment');
      t.update(ref,{status:'refunded_manually',resolution,refundReferences,resolvedAt:Date.now(),purchase:mine?p:null});
      t.update(oref,{status:'refunded'});
      if(mine)t.delete(pref);
      log(t,'refund_recorded',orderId,by,{paymentIds,refundReferences});
    }),
    recordPayout:(by,d)=>db.runTransaction(async t=>{
      const seller=id(d?.sellerUid),reference=id(d.reference),raw=Number(d.amount),amount=Math.round(raw*100);
      if(!Number.isFinite(raw)||!Number.isSafeInteger(amount)||!(amount>0))fail('invalid-argument','Bad amount');
      const ref=db.doc('payouts/'+reference),lock=db.doc('payoutLocks/'+seller);
      await t.get(lock);
      if((await t.get(ref)).exists)fail('already-exists','This reference is already recorded');
      const sum=async(c,f)=>(await t.get(db.collection(c).where('sellerUid','==',seller))).docs.reduce((n,x)=>n+f(x.data()),0);
      const due=await sum('purchases',x=>x.official?0:Math.round((x.amount-x.fee)*100))-await sum('payouts',x=>Math.round(x.amount*100));
      if(amount>due)fail('failed-precondition','Amount is more than the seller is owed');
      t.set(lock,{at:Date.now()});
      t.set(ref,{sellerUid:seller,amount:amount/100,reference,status:'paid_manually',createdAt:Date.now(),recordedBy:by});
      log(t,'payout_recorded',reference,by,{sellerUid:seller,amount:amount/100});
    })
  };
};
