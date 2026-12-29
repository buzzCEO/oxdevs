const V='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
const stop=m=>{document.querySelector('#auth').disabled=true;document.querySelector('#app').innerHTML=`<h2>${m}</h2>`;throw new Error(m)};
const [{initializeApp},A,F,AC]=await Promise.all(['app','auth','firestore','app-check'].map(n=>import(V+n+'.js'))).catch(()=>stop('Could not load the site. Check your connection and reload.'));
// Netlify serves firebase-config.json (written at build time); Firebase Hosting serves init.json itself.
async function config(){for(const u of ['/firebase-config.json','/__/firebase/init.json'])try{const r=await fetch(u);if(r.ok){const c=await r.json();if(c.apiKey&&c.projectId)return c}}catch{}
 stop('Site setup is incomplete: the Firebase config is missing. For help, DM @prototypedev on Discord.')}
const cfg=await config(),app=initializeApp(cfg);
if(cfg.appCheckSiteKey)try{AC.initializeAppCheck(app,{provider:new AC.ReCaptchaEnterpriseProvider(cfg.appCheckSiteKey),isTokenAutoRefreshEnabled:true})}catch(e){console.error('App Check failed to start',e)}
const auth=A.getAuth(app),db=F.getFirestore(app),where=F.where;
const OWNERS=['prototypeofficial12ka4@gmail.com','oxdevsteam@gmail.com'],$=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const cats=['Systems','Models','VFX','Animations','UI','Bundles','Lifetime'],LABEL={draft:'Draft',live:'Published',hidden:'Unpublished'};
let user,boss,items=[],ready=false,view=0,cat='All',q='',find='',tab='all';
const all=async(c,...w)=>(await F.getDocs(F.query(F.collection(db,c),...w))).docs.map(d=>({...d.data(),id:d.id}));
const when=t=>t?new Date(t).toLocaleString('en-IN'):'';
const html=s=>$('#app').innerHTML=s;
async function api(action,body){const r=await fetch('/.netlify/functions/api?action='+action,{method:'POST',headers:{Authorization:'Bearer '+await user.getIdToken()},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'The server is not available.');return d}
async function load(){boss=!!user?.emailVerified&&OWNERS.includes(user.email);items=(await all('products',...(boss?[]:[where('status','==','live')]))).sort((a,b)=>b.created-a.created)}
const card=p=>`<a href="#p/${esc(p.id)}"><img class="cover" src="${esc(p.cover)}" alt=""><h3>${esc(p.name)}</h3><p>${esc(p.cat)}</p><b>₹${esc(p.price)}</b></a>`;
function grid(f){$('#list').innerHTML=items.filter(p=>p.status==='live'&&f(p)&&(p.name+p.desc).toLowerCase().includes(q.toLowerCase())).map(card).join('')||'<p>Nothing here yet.</p>'}
let filter;
function shop(title,f){filter=f;html(`<h1>${title}</h1><div class="bar"><input id="q" aria-label="Search products" placeholder="Search products" value="${esc(q)}"></div>${title==='Shop'?`<div class="tabs">${['All',...cats].map(c=>`<button data-c="${c}" class="${c===cat?'on':''}">${c}</button>`).join('')}</div>`:''}<div class="grid" id="list"></div>`);grid(f)}
function product(p){html(`<p><a href="#shop">Shop</a> › ${esc(p.cat)} › ${esc(p.name)}</p><div class="pd"><div><img class="cover" id="main" src="${esc(p.cover)}" alt="${esc(p.name)}"><div class="bar">${(p.images?.length?[p.cover,...p.images]:[]).map(u=>`<img src="${esc(u)}" data-img="${esc(u)}" alt="Gallery image" width="90">`).join('')}</div><h2>Overview</h2><p style="white-space:pre-line">${esc(p.desc)}</p>${p.features?.length?`<h2>Features</h2><ul class="tiles">${p.features.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}</div><aside><b>${esc(p.cat)}</b><h1 style="font-size:2rem">${esc(p.name)}</h1><h2>₹${esc(p.price)}</h2><form id="buy" data-id="${esc(p.id)}" novalidate><label for="email">Your Email Address</label><input id="email" name="email" type="email" required autocomplete="email"><p id="err" role="alert"></p><button class="go">Buy now</button></form><p><b>Delivered via email within 24 hours.</b></p>${p.fileInfo?`<p>File: ${esc(p.fileInfo)}</p>`:''}${p.credit?`<p>Created by ${esc(p.credit)}</p>`:''}<p>Do not resell or share the files.</p><p>Support: <a href="#support">send a ticket</a> or email ${OWNERS[1]}</p></aside></div>`)}
// Which required emails are not confirmed as sent, for the Founder panel.
const MAIL={buyer:'Buyer confirmation',owner0:'Owner 1 notice',owner1:'Owner 2 notice',delivery:'Delivery confirmation'};
function unsent(o){
  const keys=[...(o.status==='paid'?['buyer','owner0','owner1']:[]),...(o.delivery==='delivered'?['delivery']:[])];
  return keys.filter(k=>{const v=o['mail_'+k];return v!=='sent'&&!(typeof v==='number'&&Date.now()-v<120000)}).map(k=>{const v=o['mail_'+k],e=o['mailError_'+k];
    return `${MAIL[k]}: ${v==='unknown'||typeof v==='number'?'may not have been sent':'not sent'}${e?` (${e})`:''}`});
}
const orderBox=o=>`<div class="box"><b>${esc(o.name)}</b> · ₹${esc(o.amount)}<br><small>${esc(o.id)} · ${when(o.createdAt)}</small><br>Buyer: ${esc(o.buyerName)} ${esc(o.email)}<br>Payment: ${esc(o.status)} ${esc(o.paymentId)} · Delivery: ${esc(o.delivery||'pending')} ${when(o.deliveredAt)}${boss&&location.hash==='#admin'?`${o.duplicatePaymentIds?.length?'<br><b>Extra payment: refund it in PhonePe</b>':''}<br>${(o.status==='paid'?['processing','delivered']:o.status==='failed'?['cancelled']:[]).map(s=>`<button data-order="${esc(o.id)}" data-to="${s}">Mark ${s}</button>`).join(' ')}${unsent(o).length?`<p role="alert"><b>Email problem</b><br>${unsent(o).map(esc).join('<br>')}<br><button data-resend="${esc(o.id)}">Retry unsent emails</button></p>`:''}`:''}</div>`;
function orderList(orders){$('#orders').innerHTML=orders.filter(o=>o.id.includes(find)&&(tab==='all'||(o.delivery||'pending')===tab)).map(orderBox).join('')||'<p>No orders.</p>'}
let orders=[];
const field=(n,l,v,x='')=>`<label>${l}<br><input name="${n}" value="${esc(v)}" ${x}></label>`;
function editor(p={}){$('#editor').innerHTML=`<form id="product" data-id="${esc(p.id||'')}">${field('name','Product name',p.name,'required')}<label>Description<br><textarea name="desc" required>${esc(p.desc)}</textarea></label><label>Features, one per line<br><textarea name="features">${esc(p.features?.join('\n'))}</textarea></label><label>Category<br><select name="cat">${cats.map(c=>`<option ${c===p.cat?'selected':''}>${c}</option>`).join('')}</select></label>${field('price','Price in INR',p.price,'type="number" min="1" step="1" required')}${field('cover','Cover image URL (https)',p.cover,'type="url" required')}<label>More image URLs, one per line<br><textarea name="images">${esc(p.images?.join('\n'))}</textarea></label>${field('fileInfo','Product file information',p.fileInfo)}${field('credit','Creator credit (optional)',p.credit)}<label>Status<br><select name="status">${Object.entries(LABEL).map(([k,v])=>`<option value="${k}" ${k===p.status?'selected':''}>${v}</option>`).join('')}</select></label><button class="go">Save product</button></form>`}
async function draw(){
 if(!ready)return;const n=++view,[h,id]=(location.hash.slice(1)||'shop').split('/');$('#banner').hidden=h!=='shop';
 if(h==='bundles')return shop('Bundles',p=>p.cat==='Bundles');
 if(h==='lifetime')return shop('Lifetime',p=>p.cat==='Lifetime');
 if(h==='p'){const p=items.find(x=>x.id===id);return p?product(p):html('<h2>Product not found</h2>')}
 if(h==='support')return html(`<h2>Support</h2><p>DM @prototypedev on Discord, email ${OWNERS[1]}, or send a ticket.</p>${user?'<form id="ticket"><textarea name="text" aria-label="Support message" required maxlength="1000" placeholder="Product, order ID and what happened"></textarea><button class="go">Send ticket</button></form>':'<p>Sign in to send a ticket.</p>'}<h2>Refunds</h2><p>If a product does not work as described, we fix it, replace it or refund you.</p>`);
 if(h==='downloads'){if(!user)return html('<h2>Sign in to see your orders</h2>');const o=await all('orders',where('uid','==',user.uid));if(n!==view)return;return html('<h2>My orders</h2>'+(o.sort((a,b)=>b.createdAt-a.createdAt).map(orderBox).join('')||'<p>No orders yet.</p>'))}
 if(h==='admin'){if(!boss)return html('<h2>Founder only</h2>');const [o,tk]=await Promise.all([all('orders'),all('tickets')]);if(n!==view)return;orders=o.sort((a,b)=>b.createdAt-a.createdAt);const paid=o.filter(x=>x.status==='paid');
  html(`<h2>Founder panel</h2><p>${paid.length} paid orders, ₹${paid.reduce((t,x)=>t+x.amount,0)} revenue</p><div id="mailfail"></div><h2>Orders</h2><div class="bar"><input id="find" aria-label="Search order ID" placeholder="Order ID" value="${esc(find)}"><select id="tab" aria-label="Delivery status">${['all','pending','processing','delivered','cancelled'].map(s=>`<option ${s===tab?'selected':''}>${s}</option>`).join('')}</select></div><div id="orders"></div><h2>Products</h2><button data-new="1">Add product</button><div id="editor"></div>${items.map(p=>`<div class="box">${esc(p.name)} · ₹${esc(p.price)} · ${LABEL[p.status]||esc(p.status)} · ${when(p.created)} <button data-edit="${esc(p.id)}">Edit</button> <button data-del="${esc(p.id)}">Delete</button></div>`).join('')}<h2>Tickets</h2>${tk.sort((a,b)=>b.createdAt-a.createdAt).map(t=>`<div class="box">${esc(t.email)}: ${esc(t.text)} <button data-close="${esc(t.id)}" ${t.status==='closed'?'disabled':''}>${t.status==='closed'?'Closed':'Close'}</button></div>`).join('')}`);const bad=orders.filter(x=>unsent(x).length);
  if(bad.length)$('#mailfail').innerHTML=`<h2>Email problems (${bad.length})</h2>${bad.map(orderBox).join('')}`;return orderList(orders)}
 shop('Shop',p=>cat==='All'||p.cat===cat)}
const run=async f=>{try{await f()}catch(e){console.error(e);if(!/popup-closed|cancelled-popup/.test(e.code))alert(e.message)}};
document.addEventListener('input',e=>{const {id,value}=e.target;if(id==='q'){q=value;grid(filter)}if(id==='find'){find=value.trim();orderList(orders)}if(id==='tab'){tab=value;orderList(orders)}});
document.addEventListener('click',e=>{const d=e.target.dataset;run(async()=>{
 if(e.target.id==='auth')return user?A.signOut(auth):A.signInWithPopup(auth,new A.GoogleAuthProvider());
 if(d.c){cat=d.c;await draw()}
 if(d.img)$('#main').src=d.img;
 if(d.new)editor();
 if(d.edit){editor(items.find(x=>x.id===d.edit));$('#editor').scrollIntoView()}
 if(d.del&&confirm('Delete this product?')){await F.deleteDoc(F.doc(db,'products',d.del));await load();await draw()}
 if(d.close){await F.updateDoc(F.doc(db,'tickets',d.close),{status:'closed'});await draw()}
 if(d.resend&&confirm('Retry unsent emails? Any marked "may not have been sent" could arrive twice, so check the Sent folder first.')){const r=await api('resend',{orderId:d.resend});alert(r.sent?'Order emails are sent.':'Some emails are still unsent. See the order for details.');await draw()}
 if(d.order&&confirm(`Mark this order ${d.to}?`)){const r=await api('delivery',{orderId:d.order,delivery:d.to});if(d.to==='delivered'&&r.mail!=='sent')alert('Marked delivered, but the email was not sent. See Email problems to retry.');await draw()}})});
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f)),b=f.querySelector('button');b.disabled=true;run(async()=>{
 for(const k in v)v[k]=v[k].trim();
 if(f.id==='buy'){const bad=!v.email||!$('#email').checkValidity()||!/\.[a-z]{2,}$/i.test(v.email);$('#err').textContent=bad?'Enter a valid email address.':user?'':'Sign in with Google to continue.';if(bad||!user)return;location.href=(await api('create',{productId:f.dataset.id,email:v.email})).url}
 if(f.id==='ticket'){const w=F.writeBatch(db),r=F.doc(F.collection(db,'tickets'));w.set(F.doc(db,'ticketLimits',user.uid),{at:F.serverTimestamp(),id:r.id});w.set(r,{uid:user.uid,email:user.email,text:v.text,createdAt:Date.now()});await w.commit().catch(()=>{throw new Error('Could not send. Please wait a minute between tickets.')});f.reset();alert('Ticket sent')}
 if(f.id==='product'){const lines=s=>s.split('\n').map(x=>x.trim()).filter(Boolean),old=items.find(x=>x.id===f.dataset.id);
  await F.setDoc(old?F.doc(db,'products',old.id):F.doc(F.collection(db,'products')),{...v,price:Number(v.price),features:lines(v.features),images:lines(v.images).filter(u=>u.startsWith('https://')),official:true,created:old?.created||Date.now()},{merge:true});await load();await draw()}
}).finally(()=>b.disabled=false)});
addEventListener('hashchange',()=>run(draw));
const returned=new URLSearchParams(location.search).get('order');let checked=false;
A.onAuthStateChanged(auth,u=>run(async()=>{user=u;$('#auth span').textContent=u?'Sign out':'Sign in with Google';ready=false;view++;await load().catch(e=>{console.error(e);items=[]});ready=true;await draw();
 if(returned&&u&&!checked){checked=true;const {status}=await api('verify',{orderId:returned});history.replaceState(null,'',location.pathname+'#downloads');await draw();if(status==='duplicate_payments'||status==='duplicate')alert(`You were charged more than once. Contact support with order ${returned}.`);else if(status!=='paid')alert(`Payment status: ${status}. If money was taken, do not pay again; contact support with order ${returned}.`)}}));
