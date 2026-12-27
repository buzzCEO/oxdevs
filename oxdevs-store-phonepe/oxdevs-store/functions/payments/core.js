// Provider-independent payment rules. PhonePe amounts are compared in paise.
function completedPayments(snapshot){
  return Array.isArray(snapshot?.paymentDetails)
    ? snapshot.paymentDetails.filter(p=>p?.state==='COMPLETED' && typeof p.transactionId==='string' && p.transactionId.length>0)
    : [];
}
function check(order,snapshot){
  if(!order||!snapshot||snapshot.orderId!==order.providerOrderId)return 'mismatch';
  if(snapshot.state==='FAILED')return 'failed';
  if(snapshot.state!=='COMPLETED')return 'pending';
  const expected=order.amount*100;
  const completed=completedPayments(snapshot);
  const matching=completed.some(p=>p.amount===expected);
  if(snapshot.amount!==expected || (snapshot.currency && snapshot.currency!==order.currency) || !matching)return 'mismatch';
  return 'paid';
}
async function settle(db,id,snapshot){
  const orderRef=db.doc('orders/'+id);
  return db.runTransaction(async tx=>{
    const order=(await tx.get(orderRef)).data();
    if(!order)return 'mismatch';
    const result=check(order,snapshot);
    if(result!=='paid'){
      if(result==='failed'&&['created','pending'].includes(order.status))tx.update(orderRef,{status:'failed'});
      return result;
    }
    const completed=completedPayments(snapshot);
    const expected=order.amount*100;
    const valid=completed.filter(p=>p.amount===expected);
    const transactionIds=[...new Set(completed.map(p=>p.transactionId))];
    const primaryPayment=valid[0];
    const paymentId=primaryPayment.transactionId;
    const purchaseRef=db.doc(`purchases/${order.uid}_${order.productId}`);
    const purchase=(await tx.get(purchaseRef)).data();
    const previousIds=Array.isArray(order.paymentIds)?order.paymentIds:[order.paymentId].filter(Boolean);
    const allIds=[...new Set([...previousIds,...transactionIds])];
    const extraIds=allIds.filter(x=>x!==order.paymentId);
    const reviewRequired=extraIds.length>0 || completed.some(p=>p.amount!==expected);

    // A second order for an already-owned product is retained for reconciliation;
    // it must never overwrite the original purchase.
    if(purchase && purchase.orderId!==id){
      tx.update(orderRef,{status:'duplicate',paymentId,paymentIds:allIds,
        additionalPaymentIds:extraIds,paymentReviewRequired:true});
      return 'duplicate';
    }

    // Repeated callbacks for the original order are idempotent. If PhonePe reports
    // another successful transaction for the same order, preserve it for refund review.
    if(purchase && purchase.orderId===id){
      if(reviewRequired)tx.update(orderRef,{status:'paid',paymentId:order.paymentId||paymentId,
        paymentIds:allIds,additionalPaymentIds:extraIds,paymentReviewRequired:true});
      return reviewRequired?'duplicate_payment':'paid';
    }

    // A refunded order must not regain access after a delayed webhook.
    if(['refund_pending','refunded'].includes(order.status)){
      tx.update(orderRef,{paymentId,paymentIds:allIds,additionalPaymentIds:extraIds,
        paymentReviewRequired:reviewRequired||order.status==='refunded'});
      return order.status;
    }

    if(order.status==='paid'){
      // Do not recreate a purchase that was deliberately removed during refund handling.
      if(reviewRequired)tx.update(orderRef,{paymentIds:allIds,additionalPaymentIds:extraIds,paymentReviewRequired:true});
      return 'paid';
    }

    tx.set(purchaseRef,{uid:order.uid,productId:order.productId,name:order.name,cat:order.cat||'',
      amount:order.amount,currency:order.currency,sellerUid:order.sellerUid,official:order.official,
      orderId:id,paymentId,fee:order.official?order.amount:Math.round(order.amount*10)/100,createdAt:Date.now()});
    tx.update(orderRef,{status:'paid',paymentId,paymentIds:allIds,
      additionalPaymentIds:extraIds,paymentReviewRequired:reviewRequired});
    return reviewRequired?'duplicate_payment':'paid';
  });
}
module.exports={check,settle};
