const V='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const stop=m=>{document.querySelector('#app').innerHTML=`<h2>${m}</h2>`;throw new Error(m)};
const [{initializeApp},A,F,S,Fn,AC]=await Promise.all(['app','auth','firestore','storage','functions','app-check'].map(n=>import(V+n+'.js'))).catch(()=>stop('Could not load the site. Check your connection and reload.'));
// Netlify serves firebase-config.json (written at build time); Firebase Hosting serves init.json itself.
async function config(){for(const u of ['/firebase-config.json','/__/firebase/init.json'])try{const r=await fetch(u);if(r.ok){const c=await r.json();if(c.apiKey&&c.projectId)return c}}catch{}
 stop('Site setup is incomplete: the Firebase config is missing.')}
const cfg=await config(),app=initializeApp(cfg);
if(cfg.appCheckSiteKey)AC.initializeAppCheck(app,{provider:new AC.ReCaptchaV3Provider(cfg.appCheckSiteKey),isTokenAutoRefreshEnabled:true});
const auth=A.getAuth(app),db=F.getFirestore(app),st=S.getStorage(app),call=(n,d)=>Fn.httpsCallable(Fn.getFunctions(app),n)(d).then(r=>r.data);
const OWNER='prototypeofficial12ka4@gmail.com',$=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"]/g,c=>`&#${c.charCodeAt(0)};`);
let user,boss,seller,items=[],cat='All',q='',sort='new',ready=false,view=0;
const MB=1024*1024,FILE_TYPES=['zip','rbxm','rbxmx','rbxl','rbxlx'],IMAGE_TYPES=['image/png','image/jpeg','image/webp','image/gif'];
const all=async(c,...w)=>(await F.getDocs(F.query(F.collection(db,c),...w))).docs.map(d=>({id:d.id,...d.data()}));
const where=F.where,rs=n=>n?'₹'+n:'Free',cats=['Systems','Models','VFX','Animations','UI','Bundles','Lifetime'];
async function load(){
 boss=user?.email===OWNER&&user.emailVerified;
 const sellerDoc=user?await F.getDoc(F.doc(db,'sellers',user.email)):null;
 seller=boss||!!sellerDoc?.exists()&&sellerDoc.data().status!=='suspended';
 const m=new Map((await all('products',where('status','==','live'))).map(p=>[p.id,p]));
 if(boss)(await all('products')).forEach(p=>m.set(p.id,p));
 items=[...m.values()].sort((a,b)=>b.created-a.created)}
const card=p=>`<a href="#p/${esc(p.id)}"><img class="cover" src="${esc(p.cover)}" alt=""><h3>${esc(p.name)}</h3><p>${esc(p.cat)} by ${esc(p.seller)}</p><b>${rs(p.price)}</b></a>`;
function grid(f){let l=items.filter(p=>p.status==='live'&&f(p)&&(p.name+p.desc).toLowerCase().includes(q.toLowerCase()));
 if(sort!=='new')l.sort((a,b)=>sort==='low'?a.price-b.price:b.price-a.price);
 $('#list').innerHTML=l.map(card).join('')||'<p>Nothing here yet.</p>'}
let filter;
function shop(title,f){filter=f;$('#app').innerHTML=`<h1>${title}</h1><div class="bar"><input id="q" placeholder="Search products" value="${esc(q)}"><select id="sort"><option value="new">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></div>${title==='Shop'?`<div class="tabs">${['All',...cats].map(c=>`<button data-c="${c}" class="${c===cat?'on':''}">${c}</button>`).join('')}</div>`:''}<div class="grid" id="list"></div>`;$('#sort').value=sort;grid(f)}
const day=t=>new Date(t).toLocaleDateString('en-IN',{dateStyle:'medium'}),STATUS={pending:'Waiting for approval',live:'Live',hidden:'Hidden'};
const need=t=>$('#app').innerHTML=`<h2>${t}</h2>`;
async function render(){
 if(!ready)return;const n=++view; // n: ignore slow results after the visitor has moved to another page
 const [h,id]=(location.hash.slice(1)||'shop').split('/');$('#banner').hidden=h!=='shop';
 if(h==='bundles')return shop('Bundles',p=>p.cat==='Bundles');
 if(h==='lifetime')return shop('Lifetime pass',p=>p.cat==='Lifetime');
 if(h==='free')return shop('Free',p=>!p.price);
 if(h==='p'){const p=items.find(x=>x.id===id);if(!p)return need('Product not found');
  return $('#app').innerHTML=`<img class="cover" src="${esc(p.cover)}" alt=""><h1>${esc(p.name)}</h1><p style="white-space:pre-line">${esc(p.desc)}</p><h2>${rs(p.price)}</h2>${p.price?`<button class="go" data-buy="${esc(p.id)}">Buy now</button> `:''}<button data-get="${esc(p.id)}">Download</button><p>Use in your own games. Do not resell or share the files.</p>`}
 if(h==='support')return $('#app').innerHTML=`<h2>Support</h2><p>DM @prototypedev on Discord, or send a ticket.</p>${user?'<form id="ticket"><textarea name="text" required maxlength="1000" placeholder="Product, order ID and what happened"></textarea><button class="go">Send ticket</button></form>':'<p>Sign in to send a ticket.</p>'}<h2>Refunds</h2><p>If a product does not work as described, we fix it, replace it or refund you.</p>`;
 if(h==='downloads'){if(!user)return need('Sign in to see your downloads');const l=(await all('purchases',where('uid','==',user.uid))).sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));const rf=await all('refunds',where('uid','==',user.uid));const orders=await all('orders',where('uid','==',user.uid));if(n!==view)return;
  const owned=new Set(l.map(x=>x.productId)),pass=l.some(x=>x.cat==='Lifetime'||items.find(p=>p.id===x.productId)?.cat==='Lifetime');
  const extra=pass?items.filter(p=>p.official&&p.status==='live'&&p.price&&p.cat!=='Lifetime'&&!owned.has(p.id)):[];
  return $('#app').innerHTML=`<h2>My downloads</h2>${l.map(x=>`<div class="box">${esc(x.name)} <button data-get="${esc(x.productId)}">Download</button><br><small>Order ${esc(x.orderId)} · ₹${esc(x.amount)}${x.createdAt?' · '+day(x.createdAt):''}</small> ${rf.some(r=>r.id===x.orderId)?'Refund: '+esc(rf.find(r=>r.id===x.orderId).status):`<button data-refund="${esc(x.orderId)}">Request refund</button>`}</div>`).join('')||'<p>No purchases yet.</p>'}${orders.filter(o=>(o.status==='duplicate'||(o.paymentIds||[]).length>1)&&!rf.some(r=>r.id===o.id)).map(o=>`<div class="box">Possible duplicate payment: ${esc(o.name)} · ₹${esc(o.amount)}<br><small>Order ${esc(o.id)} · Transactions: ${esc((o.paymentIds||[o.paymentId]).filter(Boolean).join(', '))}</small> <button data-refund="${esc(o.id)}">Request refund</button></div>`).join('')}${rf.filter(r=>!l.some(x=>x.orderId===r.id)).map(r=>`<p>${esc(r.name)} · Refund: ${esc(r.status)} · Transactions: ${esc((r.paymentIds||[r.paymentId]).filter(Boolean).join(', '))}</p>`).join('')}${extra.length?`<h2>Included in your lifetime pass</h2>${extra.map(p=>`<div class="box">${esc(p.name)} <button data-get="${esc(p.id)}">Download</button></div>`).join('')}`:''}`}
 if(h==='sell'){if(!seller)return need('Selling is invite only. Sign in with an approved Google account.');
  const [s,mine]=await Promise.all([all('purchases',where('sellerUid','==',user.uid)),all('products',where('sellerUid','==',user.uid))]);const po=await all('payouts',where('sellerUid','==',user.uid));if(n!==view)return;
  return $('#app').innerHTML=`<h2>Sell an asset</h2><p>Sales: ${s.length}. Your earnings: ₹${s.reduce((t,x)=>t+x.amount-x.fee,0).toFixed(2)}. Paid out: ₹${po.reduce((t,x)=>t+x.amount,0).toFixed(2)}</p>${po.map(x=>`<p>${day(x.createdAt)} · ₹${esc(x.amount)} · ${esc(x.reference)}</p>`).join('')}<form id="sell"><input name="name" required maxlength="60" placeholder="Name"><input name="seller" required maxlength="40" placeholder="Shop name"><select name="cat">${cats.filter(c=>boss||c!=='Lifetime').map(c=>`<option>${c}</option>`)}</select><input name="price" type="number" min="0" max="500000" step="1" required placeholder="Price in ₹ (0 = free)"><textarea name="desc" required maxlength="2000" placeholder="Description"></textarea><label>Cover image (max 5 MB) <input name="cover" type="file" accept="${IMAGE_TYPES}" required></label><label>Asset file (${FILE_TYPES.map(x=>'.'+x).join(', ')}, max 200 MB) <input name="file" type="file" accept="${FILE_TYPES.map(x=>'.'+x)}" required></label><button class="go">Upload</button></form><h2>Your products</h2>${mine.sort((a,b)=>b.created-a.created).map(p=>`<div class="box">${esc(p.name)} · ${rs(p.price)} · ${STATUS[p.status]||esc(p.status)} <button data-get="${esc(p.id)}">Check file</button></div>`).join('')||'<p>No products yet.</p>'}`}
 if(h==='admin'){if(!boss)return need('Founder only');
  const [sl,tk,pu,dup]=await Promise.all([all('sellers'),all('tickets'),all('purchases'),all('orders')]);
  const [rf,po,au]=await Promise.all(['refunds','payouts','audit'].map(c=>all(c)));if(n!==view)return;
  const due={};for(const x of pu)if(!x.official){const d=due[x.sellerUid]??={count:0,gross:0,fee:0};d.count++;d.gross+=x.amount;d.fee+=x.fee}
  const names=uid=>[...new Set(items.filter(p=>p.sellerUid===uid).map(p=>p.seller))].join(', ')||'Unknown seller';
  return $('#app').innerHTML=`<h2>Founder panel</h2><p>Sales ₹${pu.reduce((t,x)=>t+x.amount,0)}, platform fees ₹${pu.reduce((t,x)=>t+x.fee,0).toFixed(2)}</p><form id="allow"><input name="email" type="email" required placeholder="Seller's Google email"><button class="go">Allow selling</button></form>${sl.map(x=>`<p>${esc(x.id)} · ${esc(x.status||'active')} <button data-seller="${esc(x.id)}" data-status="${x.status==='suspended'?'active':'suspended'}">${x.status==='suspended'?'Reinstate':'Suspend'}</button></p>`).join('')}<h2>Seller earnings (all time)</h2>${Object.entries(due).map(([uid,d])=>`<div class="box">${esc(names(uid))}: ${d.count} sales, ₹${d.gross} gross, ₹${d.fee.toFixed(2)} platform, <b>₹${(d.gross-d.fee).toFixed(2)} to seller</b><br><small>User ID ${esc(uid)} · Paid ₹${po.filter(x=>x.sellerUid===uid).reduce((t,x)=>t+x.amount,0).toFixed(2)}</small> <button data-pay="${esc(uid)}">Record payout</button></div>`).join('')||'<p>No seller sales yet.</p>'}${dup.filter(o=>o.status==='duplicate'||(o.paymentIds||[]).length>1).length?`<h2>Duplicate payments to refund</h2>${dup.filter(o=>o.status==='duplicate'||(o.paymentIds||[]).length>1).map(o=>`<div class="box">${esc(o.name)} · ₹${esc(o.amount)}<br><small>Order ${esc(o.id)} · Transactions ${esc((o.paymentIds||[o.paymentId]).filter(Boolean).join(', '))}</small></div>`).join('')}`:''}<h2>Refund requests</h2>${rf.filter(r=>r.status==='requested').map(r=>`<div class="box">${esc(r.name)} · ₹${esc(r.amount)} · ${esc(r.reason)}<br><small>Order ${esc(r.id)} · Transactions ${esc((r.paymentIds||[r.paymentId]).filter(Boolean).join(', '))}</small> <button data-ok="${esc(r.id)}">Record refund</button> <button data-no="${esc(r.id)}">Reject</button></div>`).join('')||'<p>None.</p>'}<h2>Audit log</h2>${au.sort((a,b)=>b.at-a.at).slice(0,50).map(a=>`<p><small>${day(a.at)} · ${esc(a.action)} · ${esc(a.target)}</small></p>`).join('')}<h2>Products</h2>${items.map(p=>`<div class="box"><a href="#p/${esc(p.id)}">${esc(p.name)}</a> (${esc(p.status)}) · ${esc(p.cat)} · ${rs(p.price)} · ${esc(p.seller)} · File: ${esc(p.assetValidation||'not validated')} <button data-get="${esc(p.id)}">Check file</button> <button data-edit="${esc(p.id)}">Edit</button> <button data-set="${esc(p.id)}" data-s="${p.status==='live'?'hidden':'live'}" ${p.status!=='live'&&p.assetValidation!=='passed'?'disabled':''}>${p.status==='live'?'Hide':'Approve'}</button></div>`).join('')}<h2>Tickets</h2>${tk.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).map(t=>`<div class="box">${esc(t.email)}: ${esc(t.text)}${t.createdAt?`<br><small>${day(t.createdAt)}</small>`:''}</div>`).join('')}`}
 shop('Shop',p=>cat==='All'||p.cat===cat)}
const AUTH_ERRORS={'auth/popup-blocked':'Your browser blocked the sign-in window. Allow pop-ups and try again.','auth/unauthorized-domain':'Sign-in is not enabled for this web address yet.','auth/popup-closed-by-user':'','auth/cancelled-popup-request':''};
const run=async f=>{try{await f()}catch(e){const m=AUTH_ERRORS[e.code]??e.message;if(m)alert(m)}};
async function buy(productId,b){
 b.disabled=true;
 try{location.href=(await call('createOrder',{productId})).redirectUrl}finally{b.disabled=false}}
// Back from PhonePe: ask the server once, after sign-in has been restored.
const returned=new URLSearchParams(location.search).get('order');
if(returned){const stop=A.onAuthStateChanged(auth,u=>{if(!u)return;stop();run(async()=>{
 const {status}=await call('verifyPayment',{orderId:returned});
 history.replaceState(null,'',location.pathname);
 if(status==='paid')location.hash='downloads';
 else alert(`Payment ${status}. If money was taken, do not pay again: send a support ticket with order ID ${returned}.`);
})})}
document.addEventListener('input',e=>{if(e.target.id==='q'){q=e.target.value;grid(filter)}if(e.target.id==='sort'){sort=e.target.value;grid(filter)}});
document.addEventListener('click',e=>{const t=e.target,d=t.dataset;run(async()=>{
 if(t.id==='auth')return user?A.signOut(auth):A.signInWithPopup(auth,new A.GoogleAuthProvider());
 if(d.c){cat=d.c;await render()}
 if(d.get){location.href=(await call('getDownload',{productId:d.get})).url}
 if(d.buy){if(!user)return alert('Sign in first');await buy(d.buy,t)}
 if(d.refund){const reason=prompt('Why do you want a refund?');if(reason){await call('requestRefund',{orderId:d.refund,reason});await render()}}
 if(d.ok||d.no){const text=prompt(d.ok?'Refund EVERY listed payment transaction in PhonePe first, then enter the references separated by commas':'Reason for rejecting');if(text){const references=d.ok?text.split(',').map(x=>x.trim()).filter(Boolean):[];await call('resolveRefund',{orderId:d.ok||d.no,approve:!!d.ok,text,references});await render()}}
 if(d.pay){const amount=prompt('Amount already paid (₹)'),reference=amount&&prompt('Bank or UPI reference (letters and numbers)');if(reference){await call('recordPayout',{sellerUid:d.pay,amount,reference});await render()}}
 if(d.set){await call('adminSetProduct',{productId:d.set,patch:{status:d.s}});await load();await render()}
 if(d.edit){const p=items.find(x=>x.id===d.edit);if(!p)return;const name=prompt('Product name',p.name);if(name===null)return;const price=prompt('Price in INR',String(p.price));if(price===null)return;const desc=prompt('Description',p.desc);if(desc===null)return;await call('adminSetProduct',{productId:d.edit,patch:{name:name.trim(),price:Number(price),desc:desc.trim()}});await load();await render()}
 if(d.seller){await call('adminSetSellerStatus',{email:d.seller,status:d.status});await render()}})});
function checkFiles({cover,file}){
 if(!IMAGE_TYPES.includes(cover.type)||cover.size>=5*MB)throw new Error('Cover must be a PNG, JPG, WebP or GIF under 5 MB.');
 if(!FILE_TYPES.includes(file.name.split('.').pop().toLowerCase())||!file.size||file.size>=200*MB)throw new Error(`Asset must be a ${FILE_TYPES.map(x=>'.'+x).join(', ')} file under 200 MB.`)}
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f)),b=f.querySelector('button');b.disabled=true;run(async()=>{
 for(const k in v)if(typeof v[k]==='string')v[k]=v[k].replace(/\r\n/g,'\n').trim();
 if(Object.values(v).includes(''))throw new Error('Please fill in every field.');
 if(f.id==='ticket')await F.addDoc(F.collection(db,'tickets'),{uid:user.uid,email:user.email,text:v.text,createdAt:Date.now()});
 if(f.id==='allow')await call('adminSetSellerStatus',{email:v.email.toLowerCase(),status:'active'});
 if(f.id==='sell'){checkFiles(v);const r=F.doc(F.collection(db,'products')),path=`files/${user.uid}/${r.id}`;
  const c=S.ref(st,`covers/${user.uid}/${r.id}`);await S.uploadBytes(c,v.cover);await S.uploadBytes(S.ref(st,path),v.file,{contentDisposition:`attachment; filename="${v.file.name.replace(/[^\w.-]/g,'_')}"`});
  await F.setDoc(r,{name:v.name,seller:v.seller,cat:v.cat,desc:v.desc,price:Math.floor(+v.price),cover:await S.getDownloadURL(c),path,sellerUid:user.uid,official:boss,status:boss?'live':'pending',created:Date.now()});await load()}
 alert('Done');await render()}).finally(()=>b.disabled=false)});
addEventListener('hashchange',()=>run(render));
A.onAuthStateChanged(auth,async u=>{user=u;$('#auth span').textContent=u?'Sign out':'Sign in with Google';ready=false;view++;
 try{await load();ready=true;await render()}catch(e){console.error(e);$('#app').innerHTML='<h2>Could not load the shop. Please reload the page.</h2>'}});
