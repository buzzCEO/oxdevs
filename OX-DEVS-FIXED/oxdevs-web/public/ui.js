function home(){
 const names=CATS.filter(c=>products.some(p=>p.category==c));
 app.innerHTML=`<img class="banner" src="/banner.jpg" alt="OX DEVS"><h1>Roblox systems</h1><p>${products.length?products.length+' systems and asset packs':'Systems and asset packs'} from OX DEVS, ready to drop into your game.</p><input id="q" class="search" placeholder="Search products" aria-label="Search products"><div class="bar"><div id="chips">${['All',...names].map(n=>`<button data-c="${n}">${n} <small>${n=='All'?products.length:products.filter(p=>p.category==n).length}</small></button>`).join('')}</div><select id="f" aria-label="Price"><option value="">Free and paid</option><option value="free">Free</option><option value="paid">Paid</option></select><select id="s" aria-label="Sort by"><option value="f">Featured</option><option value="new">Newest</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="az">Name: A to Z</option></select></div><div id="list"></div>${[['Customer reviews','review'],['Product updates','update'],['Member rewards','reward']].map(([t,k])=>of(k).length?`<h2>${t}</h2>${block(of(k).slice(0,3))}`:'').join('')}<h2>Follow OX DEVS</h2><p>News lands on YouTube and Discord.</p><a class="btn" href="https://www.youtube.com/@oxdevsteam">YouTube</a><a class="btn" href="https://discord.gg/UDJJ5H86Fv">Discord</a><h2>Questions before you buy</h2>${FAQ.slice(0,4).map(([q,t])=>`<details><summary>${q}</summary><p>${t}</p></details>`).join('')}`;
 let cat='All';
 const draw=()=>{const q=$('#q').value.toLowerCase(),s=$('#s').value,f=$('#f').value;
  const l=products.filter(p=>(cat=='All'||p.category==cat)&&(!f||(p.price>0)==(f=='paid'))&&(p.name+' '+(p.tags||[])).toLowerCase().includes(q)).sort((a,b)=>s=='new'?String(b.updated||'').localeCompare(a.updated||''):s=='az'?String(a.name).localeCompare(b.name):s=='low'?a.price-b.price:s=='high'?b.price-a.price:!!b.featured-!!a.featured);
  $('#list').innerHTML=l.length?CATS.map(c=>{const g=l.filter(p=>p.category==c);return g.length?`<h2>${c} <small>${g.length}</small></h2>${cards(g)}`:''}).join(''):cards([]);
  app.querySelectorAll('[data-c]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c==cat))};
 $('#chips').onclick=e=>{const b=e.target.closest('[data-c]');if(b){cat=b.dataset.c;draw()}};app.oninput=draw;draw();
}
const prior=route;
route=function(){prior();const a=location.hash.split('/')[1];if(!a||a=='shop')home()};
Promise.all([load(),loadContent()]).then(()=>{onhashchange=route;route()});
