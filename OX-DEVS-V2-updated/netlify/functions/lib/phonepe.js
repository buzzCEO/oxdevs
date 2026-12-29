const crypto=require('crypto');
// This deployment is deliberately sandbox-only. Live merchant payments are not enabled in this codebase.
const live=()=>false;
const base=()=>live()?'https://api.phonepe.com/apis/pg':'https://api-preprod.phonepe.com/apis/pg-sandbox';
async function json(url,init){
  const r=await fetch(url,{...init,signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('PhonePe HTTP '+r.status);
  return r.json();
}
async function headers(c){
  const url=live()?'https://api.phonepe.com/apis/identity-manager/v1/oauth/token':base()+'/v1/oauth/token';
  const t=await json(url,{method:'POST',body:new URLSearchParams({client_id:c.id,client_version:c.version,client_secret:c.secret,grant_type:'client_credentials'})});
  return {'Content-Type':'application/json',Authorization:'O-Bearer '+t.access_token};
}
exports.create=async(c,merchantOrderId,amount,redirectUrl)=>{
  const result=await json(base()+'/checkout/v2/pay',{method:'POST',headers:await headers(c),
    body:JSON.stringify({merchantOrderId,amount:amount*100,paymentFlow:{type:'PG_CHECKOUT',merchantUrls:{redirectUrl}}})});
  let target;
  try{target=new URL(result.redirectUrl)}catch{throw new Error('PhonePe returned an invalid checkout URL')}
  if(typeof result.orderId!=='string'||!result.orderId||result.orderId.length>128||
     !/^[A-Za-z0-9_-]+$/.test(result.orderId)||target.protocol!=='https:'||
     !(target.hostname==='phonepe.com'||target.hostname.endsWith('.phonepe.com')))
    throw new Error('PhonePe returned an invalid checkout response');
  return result;
};
exports.status=async(c,id)=>json(`${base()}/checkout/v2/order/${id}/status?details=true`,{headers:await headers(c)});
exports.validHook=(user,pass,header)=>{
  if(!user||!pass)return false;
  const a=Buffer.from(crypto.createHash('sha256').update(user+':'+pass).digest('hex')),b=Buffer.from(String(header||''));
  return a.length===b.length&&crypto.timingSafeEqual(a,b);
};

// PhonePe Refund API (per order and amount, not per transaction).
exports.refund=async(c,merchantRefundId,originalMerchantOrderId,amount)=>json(base()+'/payments/v2/refund',{method:'POST',headers:await headers(c),body:JSON.stringify({merchantRefundId,originalMerchantOrderId,amount})});
exports.refundStatus=async(c,id)=>json(`${base()}/payments/v2/refund/${id}/status`,{headers:await headers(c)});
exports.isLive=live;
exports.base=base;
