const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const url=u=>/^https:\/\//.test(u||'')?esc(u):'';
const CATS=['Deluxe Systems','Standard Systems','Asset Packs','Free Systems','Scripts','UI Kits','Models','Animations','VFX','Development Tools','Bundles'];
let products=[],problem='';
const val=v=>'arrayValue'in v?(v.arrayValue.values||[]).map(val):'integerValue'in v?+v.integerValue:Object.values(v)[0];
async function load(){
 if(!OX.projectId){problem='The catalogue is not connected yet.';return}
 try{const r=await fetch(`https://firestore.googleapis.com/v1/projects/${OX.projectId}/databases/(default)/documents:runQuery?key=${OX.apiKey}`,{method:'POST',body:JSON.stringify({structuredQuery:{from:[{collectionId:'products'}],where:{fieldFilter:{field:{fieldPath:'published'},op:'EQUAL',value:{booleanValue:true}}}}})});
  if(!r.ok)throw 0;
  products=(await r.json()).filter(x=>x.document).map(x=>({id:x.document.name.split('/').pop(),...Object.fromEntries(Object.entries(x.document.fields).map(([k,v])=>[k,val(v)]))}));
 }catch{problem='Products could not be loaded. Refresh to try again.'}
}
const price=p=>p.price>0?'$'+(+p.price).toFixed(2):'Free';
const cards=l=>l.length?`<div class="grid">${l.map(p=>`<a class="card" href="#/p/${esc(p.id)}">${url(p.image)?`<img src="${url(p.image)}" alt="">`:''}<h3>${esc(p.name)}</h3><b>${price(p)}</b></a>`).join('')}</div>`:`<p>${problem||'No products here yet.'}</p>`;
function shop(cat){
 app.innerHTML=`<h1>${esc(cat||'Shop')}</h1><input id="q" placeholder="Search name or tag" aria-label="Search"><select id="c" aria-label="Category"><option value="">All categories</option>${CATS.map(c=>`<option ${c==cat?'selected':''}>${c}</option>`).join('')}</select><select id="f" aria-label="Price"><option value="">Free and paid</option><option value="free">Free</option><option value="paid">Paid</option></select><select id="s" aria-label="Sort"><option value="new">Newest</option><option value="az">A to Z</option><option value="low">Price, low to high</option></select><div id="list"></div>`;
 const draw=()=>{const q=$('#q').value.toLowerCase(),c=$('#c').value,f=$('#f').value,s=$('#s').value;
  const l=products.filter(p=>(!c||(c=='Free Systems'?!(p.price>0):p.category==c))&&(!f||(p.price>0)==(f=='paid'))&&(p.name+' '+(p.tags||[])).toLowerCase().includes(q));
  l.sort((a,b)=>s=='az'?String(a.name).localeCompare(b.name):s=='low'?a.price-b.price:String(b.updated).localeCompare(a.updated));
  $('#list').innerHTML=cards(l)};
 app.oninput=draw;draw();
}
function product(id){
 const p=products.find(x=>x.id==id);if(!p){app.innerHTML=`<p>${problem||'Product not found.'}</p>`;return}
 const link=url(p.price>0?p.builtByBitUrl:p.downloadUrl),label=p.price>0?'Buy now':'Get free product';
 app.innerHTML=`<h1>${esc(p.name)}</h1>${url(p.image)?`<img class="cover" src="${url(p.image)}" alt="">`:''}<p><b>${price(p)}</b></p>${link?`<a class="btn" href="${link}">${label}</a>`:`<button class="btn" disabled>Coming soon</button>`}<a class="btn" href="#/support">Get support</a>`+
 [['Description','description'],['Features','features'],['Included files','files'],['Compatibility','compatibility'],['Requirements','requirements'],['Installation','installation'],['Version','version'],['Changelog','changelog'],['Last updated','updated']].filter(([,k])=>p[k]).map(([t,k])=>`<h2>${t}</h2><p class="text">${esc([].concat(p[k]).join('\n'))}</p>`).join('');
}
const FAQ=[['What is OX DEVS?','A Roblox development studio and marketplace for systems, assets and other digital products.'],['Do I need an account for free products?','No. Open the product and select Get free product.'],['How do I buy a product?','Select Buy now to open its external checkout listing. Coming soon means it is not on sale yet.'],['I lost my files or my purchase is missing.','Open a support ticket with your order ID and product name.'],['Are refunds available?','See the Refunds page. Your consumer rights still apply.'],['Can I sell through OX DEVS?','Contact us by email. Every product is reviewed manually.']];
const DRAFT='Draft for review before publication.\n\n';
const POL={terms:['Terms',DRAFT+'Products are digital and licensed under the licence stated with each product. Do not resell or redistribute files unless that licence allows it. OX DEVS keeps its intellectual property. Checkout is handled by an external provider under its own terms. You are responsible for checking compatibility before buying. We may end access for licence abuse. Support is through Discord or email.'],
refunds:['Refunds',DRAFT+'Contact support about duplicate payments, failed delivery or defective products, with your order ID. We will look into it and offer a fix, replacement or refund as appropriate. Nothing here limits your legal consumer rights.'],
privacy:['Privacy',DRAFT+'If you sign in with Google, we store your email, orders and file requests in Firebase. We run no analytics. Our hosting, database and font providers receive technical data such as your IP address. External checkout and Discord have their own privacy policies. If you email us, we use your details to answer you. To ask for access or deletion, email oxdevsteam@gmail.com.']};
function route(){
 let h=location.hash;try{h=decodeURIComponent(h)}catch{}const [,a,b]=h.split('/');app.oninput=null;$('nav').classList.remove('open');$('#menu').setAttribute('aria-expanded',false);scrollTo(0,0);
 if(a=='shop')shop();else if(a=='c')shop(b);else if(a=='p')product(b);
 else if(a=='faq'){app.innerHTML='<h1>FAQs</h1><input id="q" placeholder="Search FAQs" aria-label="Search FAQs"><div id="list"></div>';const d=()=>$('#list').innerHTML=FAQ.filter(x=>x.join(' ').toLowerCase().includes($('#q').value.toLowerCase())).map(([q,t])=>`<details><summary>${q}</summary><p>${t}</p></details>`).join('')||'<p>No matching questions.</p>';app.oninput=d;d()}
 else if(a=='account'||a=='admin'){app.innerHTML='<p>Loading…</p>';window.oxAccount?.(a,app)}
 else if(a=='support')app.innerHTML='<h1>Support</h1><p class="text">Include the product name, your order ID if you have one, and what went wrong. This covers orders, lost files, installation and troubleshooting.</p><a class="btn" href="https://discord.gg/4gzaPRZdPh">Open a ticket</a><a class="btn" href="mailto:oxdevsteam@gmail.com">Email support</a>';
 else if(a=='policies'&&POL[b])app.innerHTML=`<h1>${POL[b][0]}</h1><p class="text">${POL[b][1]}</p>`;
 else{const f=products.filter(p=>p.featured);app.innerHTML=`<section class="hero"><div><h1>Systems and assets for your Roblox game</h1><p>OX DEVS is a Roblox development studio and digital marketplace.</p><a class="btn" href="#/shop">Shop now</a><a class="btn" href="#/c/Free Systems">Explore free systems</a></div></section><h2>Featured</h2>${cards(f)}`}
}
$('#menu').onclick=e=>e.target.setAttribute('aria-expanded',$('nav').classList.toggle('open'));
$('#y').textContent=new Date().getFullYear();
