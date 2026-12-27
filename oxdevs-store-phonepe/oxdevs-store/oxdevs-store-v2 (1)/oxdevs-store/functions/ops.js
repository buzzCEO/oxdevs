// Refunds and payouts. Money is compared in paise; founder actions are audited transactionally.
module.exports=(db,fail)=>{
  const id=v=>typeof v==='string'&&/^[\\w-]{1,128}$/.test(v)?v:fail('invalid-argument','Bad request');
  const note=v=>typeof v==='string'&&v.trim()&&v.length<=500?v.trim():fail('invalid-argument','Please give a short reason or reference');
  const log=(t,action,target,by,extra={})=>t.set(db.collection('audit').doc(),{action,target,by,at:Date.now(),...extra});
  return {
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
      t.update(ref,{status:'refunded_manually',resolution,resolvedAt:Date.now(),purchase:mine?p:null});
      t.update(oref,{status:'refunded'});
      if(mine)t.delete(pref);
      log(t,'refund_recorded',orderId,by,{paymentIds:r.paymentIds||[r.paymentId].filter(Boolean)});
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
