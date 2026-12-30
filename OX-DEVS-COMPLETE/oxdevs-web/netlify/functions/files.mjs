// Protected files. Firestore rules check the caller's token, so no service account is needed.
import{getStore}from'@netlify/blobs';
const base=()=>`https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID}/databases/(default)/documents/`;
export default async req=>{
 const auth=req.headers.get('authorization')||'',q=new URL(req.url).searchParams,store=getStore({name:'files',consistency:'strong'});
 const read=p=>fetch(base()+p,{headers:{authorization:auth}});
 const no=(s,m)=>new Response(m,{status:s});
 if(!auth.startsWith('Bearer '))return no(401,'Sign in first');
 if(req.method==='POST'){
  let uid;try{uid=JSON.parse(Buffer.from(auth.split('.')[1],'base64url')).user_id}catch{return no(401,'Bad token')}
  const key=q.get('key')||'';
  if(!/^[\w.-]{1,120}$/.test(key))return no(400,'Bad file name');
  if(!(await read('admins/'+encodeURIComponent(uid))).ok)return no(403,'Founder only');
  const i=+q.get('part')||0,n=+q.get('parts')||1;
  await store.set(key+'.'+i,await req.arrayBuffer(),{metadata:{parts:n}});return no(200,'Saved');
 }
 const r=await read('orders/'+encodeURIComponent(q.get('order')||'-'));
 if(!r.ok)return no(403,'Not your order');
 const f=(await r.json()).fields;
 if(f?.status?.stringValue!=='verified'||!f.file?.stringValue)return no(403,'Not available');
 const name=f.file.stringValue,part=Math.max(0,parseInt(q.get('part'))||0);
 const hit=await store.getWithMetadata(name+'.'+part,{type:'arrayBuffer'});
 return hit?new Response(hit.data,{headers:{'content-type':'application/octet-stream','x-parts':String(hit.metadata.parts||1),'cache-control':'no-store'}}):no(404,'File missing');
};
export const config={path:'/api/files',rateLimit:{windowLimit:120,windowSize:60,aggregateBy:['ip','domain']}};
