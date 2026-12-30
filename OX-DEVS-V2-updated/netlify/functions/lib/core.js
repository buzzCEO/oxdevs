// Provider-independent settlement rules. All monetary values from PhonePe are in paise.
function completedPayments(s){
  const seen=new Set(),out=[];
  for(const p of Array.isArray(s?.paymentDetails)?s.paymentDetails:[]){
    if(p?.state!=='COMPLETED'||typeof p.transactionId!=='string'||!p.transactionId.trim())continue;
    if(seen.has(p.transactionId))continue;
    seen.add(p.transactionId);out.push(p);
  }
  return out;
}
function paise(value){
  if(Number.isSafeInteger(value)&&value>=0)return value;
  if(typeof value==='string'&&/^\d+$/.test(value)){
    const n=Number(value);if(Number.isSafeInteger(n))return n;
  }
  return null;
}
function check(o,s,merchantOrderId){
  if(!o||!s)return 'mismatch';
  const orderMatches=(typeof merchantOrderId==='string'&&merchantOrderId.length>0&&s.merchantOrderId===merchantOrderId)||
    (o.providerOrderId&&s.orderId===o.providerOrderId)||
    (!o.providerOrderId&&s.orderId===merchantOrderId);
  if(!orderMatches)return 'mismatch';
  const payments=completedPayments(s);
  if(payments.length===0){
    if(['FAILED','EXPIRED'].includes(s.state))return 'failed';
    return s.state==='COMPLETED'?'mismatch':'pending';
  }
  const want=o.amount*100,reported=paise(s.amount);
  if(!Number.isSafeInteger(want)||want<=0||reported!==want||
     (s.currency&&s.currency!==o.currency)||payments.length===0||
     payments.some(p=>paise(p.amount)!==want))return 'mismatch';
  return 'paid';
}
async function settle(db,id,s){
  const ref=db.doc('orders/'+id);
  return db.runTransaction(async t=>{
    const snap=await t.get(ref),o=snap.data();
    if(!o)return 'not-found';
    const result=check(o,s,id);
    if(result!=='paid'){
      if(result==='failed'&&['created','pending'].includes(o.status))t.update(ref,{status:'failed'});
      return result;
    }
    const payments=completedPayments(s),paymentIds=payments.map(p=>p.transactionId);
    const pref=db.doc(`purchases/${o.uid}_${o.productId}`),had=(await t.get(pref)).data();
    const primary=paymentIds[0];
    const previous=Array.isArray(o.paymentIds)?o.paymentIds:[o.paymentId].filter(Boolean);
    const allIds=[...new Set([...previous,...paymentIds])];
    const duplicates=allIds.slice(1);
    // A refund is terminal: a delayed webhook/status poll must never restore access.
    if(['refund_pending','refunded'].includes(o.status)){
      const done=o.refundedPaymentIds||[],late=done.length>0&&allIds.some(x=>!done.includes(x));
      t.update(ref,{paymentIds:allIds,duplicatePaymentIds:duplicates,...(late?{status:'duplicate'}:{})});
      return late?'duplicate_payments':o.status;
    }
    if(had){
      if(had.orderId!==id){
        t.update(ref,{status:'duplicate',paymentId:primary,paymentIds:allIds,duplicatePaymentIds:duplicates});
        return 'duplicate';
      }
      t.update(ref,{paymentId:primary,paymentIds:allIds,duplicatePaymentIds:duplicates});
      return duplicates.length?'duplicate_payments':'paid';
    }
    if(['paid','duplicate'].includes(o.status)){
      t.update(ref,{paymentId:primary,paymentIds:allIds,duplicatePaymentIds:duplicates});
      return 'duplicate_payments';
    }
    t.set(pref,{uid:o.uid,productId:o.productId,name:o.name,cat:o.cat||'',amount:o.amount,currency:o.currency,sellerUid:o.sellerUid,official:o.official,
      orderId:id,paymentId:primary,fee:o.official?o.amount:Math.round(o.amount*10)/100,createdAt:Date.now()});
    t.update(ref,{status:'paid',paymentId:primary,paymentIds:allIds,duplicatePaymentIds:duplicates});
    return duplicates.length?'duplicate_payments':'paid';
  });
}
module.exports={check,settle,completedPayments};
