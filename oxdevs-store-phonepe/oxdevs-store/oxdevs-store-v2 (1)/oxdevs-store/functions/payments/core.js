// Provider-independent rules. Amounts are compared in paise.
function check(o,s){
  if(!o||!s||s.orderId!==o.providerOrderId)return 'mismatch';
  if(s.state==='FAILED')return 'failed';
  if(s.state!=='COMPLETED')return 'pending';
  const want=o.amount*100,p=(s.paymentDetails||[]).find(x=>x.state==='COMPLETED');
  if(s.amount!==want||(s.currency&&s.currency!==o.currency)||!p||p.amount!==want||!p.transactionId)return 'mismatch';
  return 'paid';
}
async function settle(db,id,s){
  const ref=db.doc('orders/'+id);
  return db.runTransaction(async t=>{
    const o=(await t.get(ref)).data(),r=check(o,s);
    if(r!=='paid'){
      if(r==='failed'&&['created','pending'].includes(o.status))t.update(ref,{status:'failed'});
      return r;
    }
    const pref=db.doc(`purchases/${o.uid}_${o.productId}`),had=(await t.get(pref)).data();
    const paymentId=s.paymentDetails.find(x=>x.state==='COMPLETED').transactionId;
    if(had){if(had.orderId!==id)t.update(ref,{status:'duplicate',paymentId});return r}
    if(['paid','refund_pending','refunded'].includes(o.status))return o.status;
    t.set(pref,{uid:o.uid,productId:o.productId,name:o.name,cat:o.cat||'',amount:o.amount,currency:o.currency,sellerUid:o.sellerUid,official:o.official,
      orderId:id,paymentId,fee:o.official?o.amount:Math.round(o.amount*10)/100,createdAt:Date.now()});
    t.update(ref,{status:'paid',paymentId});
    return r;
  });
}
module.exports={check,settle};
