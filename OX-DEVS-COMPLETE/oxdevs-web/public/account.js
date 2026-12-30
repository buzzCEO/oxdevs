import{initializeApp}from'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import{getAuth,GoogleAuthProvider,signInWithPopup,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,signOut,onAuthStateChanged}from'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import{getFirestore,collection,doc,getDoc,getDocs,setDoc,addDoc,updateDoc,deleteDoc,query,where}from'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
let auth,db,user;
if(OX.projectId){const a=initializeApp({apiKey:OX.apiKey,projectId:OX.projectId,authDomain:OX.projectId+'.firebaseapp.com'});auth=getAuth(a);db=getFirestore(a);onAuthStateChanged(auth,u=>{user=u;if(/#\/(account|admin)/.test(location.hash))route()})}
const all=async q=>(await getDocs(q)).docs.map(d=>({id:d.id,...d.data()}));
const on=(s,f)=>document.querySelectorAll(s).forEach(e=>e.onclick=async()=>{try{await f(e)}catch(x){alert('That did not work: '+(x.code||x.message))}});
window.oxAccount=async(page,el)=>{
 if(!auth){el.innerHTML='<h1>Account</h1><p>Sign-in is not connected yet.</p>';return}
 if(!user){el.innerHTML='<h1>Sign in</h1><p>Signing in with Google also creates your account.</p><button class="btn" id="in">Continue with Google</button><div class="form"><input id="em" type="email" placeholder="Email" aria-label="Email"><input id="pw" type="password" placeholder="Password" aria-label="Password"></div><button class="btn" id="li">Sign in</button><button class="btn" id="reg">Create account</button><button class="btn" id="rs">Reset password</button>';on('#li',()=>signInWithEmailAndPassword(auth,$('#em').value,$('#pw').value));on('#reg',async()=>{const c=await createUserWithEmailAndPassword(auth,$('#em').value,$('#pw').value);await sendEmailVerification(c.user);alert('Check your email to verify, then sign in again.')});on('#rs',async()=>{await sendPasswordResetEmail(auth,$('#em').value);alert('If that account exists, a reset email is on its way.')});on('#in',()=>signInWithPopup(auth,new GoogleAuthProvider()));return}
 if(!user.emailVerified){el.innerHTML='<h1>Verify your email</h1><p>Open the link we emailed you, then sign out and back in.</p><button class="btn" id="out">Sign out</button>';on('#out',()=>signOut(auth));return}
 try{await(page=='admin'?admin(el):orders(el))}catch(x){el.innerHTML=`<p>Could not load this page (${esc(x.code||x.message)}).</p>`}
};
async function orders(el){
 const l=await all(query(collection(db,'orders'),where('email','==',user.email)));
 el.innerHTML=`<h1>My orders</h1><p>${esc(user.email)} <button class="btn" id="out">Sign out</button></p>`+(l.map(o=>`<div class="card"><h3>${esc(o.product)}</h3><p>Order ${esc(o.id)}, ${esc(o.date)}, ${esc(o.status)}</p>${o.status=='verified'&&url(o.fileUrl)?`<a class="btn" href="${url(o.fileUrl)}">Download</a>`:''}${o.status=='verified'&&o.file?`<button class="btn" data-f="${esc(o.id)}" data-n="${esc(o.file)}">Download file</button>`:''}<button class="btn" data-r="${esc(o.id)}">Request new file</button></div>`).join('<br>')||'<p>No orders for this email yet. If you bought something, open a support ticket.</p>');
 on('[data-f]',async e=>{const buf=[];for(let i=0,n=1;i<n;i++){const r=await fetch('/api/files?order='+encodeURIComponent(e.dataset.f)+'&part='+i,{headers:{authorization:'Bearer '+await user.getIdToken()}});if(!r.ok)throw Error(await r.text());n=+r.headers.get('x-parts')||1;buf.push(await r.blob())}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(buf));a.download=e.dataset.n;a.click()});
 on('#out',()=>signOut(auth));
 on('[data-r]',async e=>{const why=prompt('Why do you need the file again?');if(!why)return;await addDoc(collection(db,'requests'),{orderId:e.dataset.r,email:user.email,why:why.slice(0,1000),status:'pending'});alert('Request sent. Check back here or in your support ticket.')});
}
const F=['name','category','price','image','builtByBitUrl','downloadUrl','tags','description','features','files','compatibility','requirements','installation','version','changelog','updated','gallery'];
async function admin(el){
 if(!(await getDoc(doc(db,'admins',user.uid))).exists()){el.innerHTML=`<p>Founder access only. Your user ID: ${esc(user.uid)}</p>`;return}
 const [ps,os,rs]=await Promise.all(['products','orders','requests'].map(c=>all(collection(db,c))));
 el.innerHTML=`<h1>Founder dashboard</h1><h2>Product</h2><select id="pick"><option value="">New product</option>${ps.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><div class="form">${F.map(f=>`<label>${f}<textarea id="p_${f}" rows="1"></textarea></label>`).join('')}<label><input type="checkbox" id="pub"> Published</label><label><input type="checkbox" id="feat"> Featured</label></div><button class="btn" id="save">Save product</button><button class="btn" id="del">Delete product</button>
 <h2>Add or verify an order</h2><div class="form">${['orderId','email','product','fileUrl','file'].map(f=>`<label>${f}<input id="o_${f}"></label>`).join('')}<label>status<select id="o_status"><option>pending</option><option>verified</option><option>rejected</option><option>refunded</option></select></label></div><button class="btn" id="os">Save order</button>
 ${os.map(o=>`<p>${esc(o.id)}: ${esc(o.email)}, ${esc(o.product)}, ${esc(o.status)}</p>`).join('')}
 <h2>File requests</h2>${rs.map(r=>`<p>${esc(r.orderId)}, ${esc(r.email)}: ${esc(r.why)} (${esc(r.status)}) ${['approved','rejected','resolved'].map(s=>`<button class="btn" data-id="${esc(r.id)}" data-s="${s}">${s}</button>`).join('')}</p>`).join('')||'<p>None.</p>'}`;
 const v=id=>$('#'+id).value.trim();
 $('#pick').onchange=()=>{const p=ps.find(x=>x.id==v('pick'))||{};F.forEach(f=>$('#p_'+f).value=[].concat(p[f]??'').join('\n'));$('#pub').checked=!!p.published;$('#feat').checked=!!p.featured};
 on('#save',async()=>{const d=Object.fromEntries(F.map(f=>[f,v('p_'+f)]));d.price=+d.price||0;if(d.price<0)return alert('Price cannot be negative.');if(['image','builtByBitUrl','downloadUrl'].some(k=>d[k]&&!url(d[k])))return alert('Links must start with https://');d.updated=d.updated||new Date().toISOString().slice(0,10);['tags','features','gallery'].forEach(f=>d[f]=d[f].split('\n').filter(Boolean));if(!d.name)return alert('Add a name.');if(d.price>0)d.downloadUrl='';d.published=$('#pub').checked;d.featured=$('#feat').checked;const id=v('pick');await(id?setDoc(doc(db,'products',id),d):addDoc(collection(db,'products'),d));alert('Saved. Refresh to update the shop.');admin(el)});
 on('#del',async()=>{if(v('pick')&&confirm('Delete this product?')){await deleteDoc(doc(db,'products',v('pick')));admin(el)}});
 on('#os',async()=>{const id=v('o_orderId'),status=v('o_status');if(!id||!v('o_email')||id.includes('/'))return alert('Enter an order ID (no slashes) and email.');await setDoc(doc(db,'orders',id),{email:v('o_email').toLowerCase(),product:v('o_product'),status,fileUrl:status=='verified'?v('o_fileUrl'):'',file:v('o_file'),date:new Date().toISOString().slice(0,10)});admin(el)});
 on('[data-s]',async e=>{await updateDoc(doc(db,'requests',e.dataset.id),{status:e.dataset.s});admin(el)});
 await extras(el);
}
async function extras(el){
 const [cs,as]=await Promise.all(['content','applications'].map(c=>all(collection(db,c))));
 el.insertAdjacentHTML('beforeend',`<h2>Upload a paid file</h2><input type="file" id="up"><button class="btn" id="upb">Upload</button>
 <h2>Content</h2><p>For a policy, the title is Terms, Refunds or Privacy.</p><select id="cp"><option value="">New entry</option>${cs.map(c=>`<option value="${esc(c.id)}">${esc(c.type)}: ${esc(c.title)}</option>`).join('')}</select><div class="form"><select id="ct">${['faq','update','reward','review','policy'].map(t=>`<option>${t}</option>`).join('')}</select><input id="ch" placeholder="Title"><input id="cv" placeholder="Version (updates)"><textarea id="cb" rows="6" placeholder="Text"></textarea></div><button class="btn" id="cs">Save entry</button><button class="btn" id="cd">Delete entry</button>
 <h2>Creator applications</h2>${as.map(a=>`<p class="text">${esc(Object.entries(a).filter(([k])=>k!='id').map(([k,v])=>k+': '+v).join('\n'))}</p>`).join('')||'<p>None.</p>'}`);
 on('#upb',async()=>{const f=$('#up').files[0];if(!f)return;const key=f.name.replace(/[^\w.-]/g,'_'),S=3500000,n=Math.ceil(f.size/S)||1;for(let i=0;i<n;i++){const r=await fetch(`/api/files?key=${encodeURIComponent(key)}&part=${i}&parts=${n}`,{method:'POST',headers:{authorization:'Bearer '+await user.getIdToken()},body:f.slice(i*S,(i+1)*S)});if(!r.ok)return alert('Upload failed: '+await r.text())}alert('Uploaded. Enter this as the order file: '+key)});
 $('#cp').onchange=()=>{const c=cs.find(x=>x.id==$('#cp').value)||{};$('#ct').value=c.type||'faq';$('#ch').value=c.title||'';$('#cv').value=c.version||'';$('#cb').value=c.body||''};
 on('#cs',async()=>{const d={type:$('#ct').value,title:$('#ch').value.trim(),version:$('#cv').value.trim(),body:$('#cb').value},id=$('#cp').value;if(!d.title)return alert('Add a title.');await(id?setDoc(doc(db,'content',id),d):addDoc(collection(db,'content'),d));admin(el)});
 on('#cd',async()=>{const id=$('#cp').value;if(id&&confirm('Delete this entry?')){await deleteDoc(doc(db,'content',id));admin(el)}});
}
onhashchange?.();
