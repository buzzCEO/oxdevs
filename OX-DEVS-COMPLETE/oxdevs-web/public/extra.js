let content=[];
const of=t=>content.filter(x=>x.type==t);
const block=l=>l.map(x=>`<details open><summary>${esc(x.title)} ${esc(x.version)}</summary><p class="text">${esc(x.body)}</p></details>`).join('')||'<p>Nothing published yet.</p>';
const base=route;
route=function(){
 let h=location.hash;try{h=decodeURIComponent(h)}catch{}const [,a,b]=h.split('/');
 base();
 if(a=='updates')app.innerHTML='<h1>Product updates</h1>'+block(of('update'));
 else if(a=='rewards')app.innerHTML='<h1>Member rewards</h1>'+block(of('reward'));
 else if(a=='faq'){of('faq').forEach(x=>{if(!FAQ.some(f=>f[0]==esc(x.title)))FAQ.push([esc(x.title),esc(x.body)])});base()}
 else if(a=='policies'){const p=of('policy').find(x=>x.title.toLowerCase()==b);if(p)app.innerHTML=`<h1>${esc(p.title)}</h1><p class="text">${esc(p.body)}</p>`}
 else if(a=='sell'){app.innerHTML=`<h1>Become a creator</h1><p class="text">Submit work you own or may distribute, with a preview link. Every application is reviewed by hand and nothing is published automatically.</p><div class="form">${['name','discord','email','portfolio','category','description','preview'].map(f=>`<label>${f}<input id="a_${f}" maxlength="1000"></label>`).join('')}</div><input id="hp" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px"><button class="btn" id="send">Send application</button><p id="msg" role="status"></p>`;
  $('#send').onclick=async()=>{if($('#hp').value)return;const f={};for(const i of app.querySelectorAll('.form input')){if(!i.value.trim())return $('#msg').textContent='Fill in every field.';f[i.id.slice(2)]={stringValue:i.value.trim()}}
   const r=OX.projectId&&await fetch(`https://firestore.googleapis.com/v1/projects/${OX.projectId}/databases/(default)/documents/applications?key=${OX.apiKey}`,{method:'POST',body:JSON.stringify({fields:f})}).catch(()=>0);
   $('#msg').textContent=r&&r.ok?'Application sent.':'Not sent. Email oxdevsteam@gmail.com instead.';if(r&&r.ok)$('#send').disabled=true}}
 else if(a=='p'){const p=products.find(x=>x.id==b);if(p)app.insertAdjacentHTML('beforeend',[].concat(p.gallery||[]).filter(url).map(u=>`<img class="cover" src="${url(u)}" alt="">`).join('')+`<p><a href="#/updates">Product updates</a></p><h2>Related</h2>${cards(products.filter(x=>x.category==p.category&&x.id!=p.id).slice(0,4))}`)}
 else if(!a){const sec=(t,l)=>l.length?`<h2>${t}</h2>${cards(l.slice(0,4))}`:'',cat=c=>products.filter(p=>p.category==c);
  app.insertAdjacentHTML('beforeend',sec('Deluxe systems',cat('Deluxe Systems'))+sec('Asset packs',cat('Asset Packs'))+sec('Free resources',products.filter(p=>!(p.price>0)))+sec('Latest releases',[...products].sort((x,y)=>String(y.updated).localeCompare(x.updated)))+[['Member rewards','reward'],['Product updates','update'],['Customer reviews','review']].map(([t,k])=>of(k).length?`<h2>${t}</h2>${block(of(k).slice(0,3))}`:'').join('')+`<h2>Why OX DEVS</h2><p>Each product page states what is included, what it works with and how to install it.</p><h2>Community</h2><a class="btn" href="https://discord.gg/UDJJ5H86Fv">Join Discord</a><a class="btn" href="#/faq">Read the FAQs</a>`)}
};
async function loadContent(){if(!OX.projectId)return;try{const r=await(await fetch(`https://firestore.googleapis.com/v1/projects/${OX.projectId}/databases/(default)/documents/content?pageSize=300&key=${OX.apiKey}`)).json();content=(r.documents||[]).map(d=>Object.fromEntries(Object.entries(d.fields).map(([k,v])=>[k,val(v)])))}catch{}}
