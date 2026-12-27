// Security rules tests. Needs Java and the Firebase emulators:  cd tests/rules && npm install && npm test
import {test,before,after,beforeEach} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds as yes,assertFails as no} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,addDoc,collection} from 'firebase/firestore';
import {ref,uploadBytes,getBytes} from 'firebase/storage';

const OWNER='prototypeofficial12ka4@gmail.com',ID='A'.repeat(20);
let env;
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-oxdevs',
  firestore:{rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')},
  storage:{rules:readFileSync(new URL('../../storage.rules',import.meta.url),'utf8')}})});
after(()=>env.cleanup());
beforeEach(async()=>{await env.clearFirestore();await env.clearStorage();
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'sellers/s@x.com'),{added:1}))});

const as=(uid,email,email_verified=true)=>env.authenticatedContext(uid,{email,email_verified});
const seller=()=>as('s','s@x.com'),buyer=()=>as('b','b@x.com'),boss=()=>as('o',OWNER);
const product=(o={})=>({name:'n',seller:'shop',cat:'UI',desc:'d',price:10,cover:'https://firebasestorage.googleapis.com/v0/b/x/o/c',path:'files/s/'+ID,sellerUid:'s',official:false,status:'pending',created:Date.now(),...o});
const create=(who,data,id=ID)=>setDoc(doc(who.firestore(),'products/'+id),data);

test('only approved sellers can list, and only as pending',async()=>{
  await yes(create(seller(),product()));
  await yes(create(seller(),product({path:'files/s/'+'C'.repeat(20)}),'C'.repeat(20)));
  await no(create(buyer(),product({sellerUid:'b',path:'files/b/'+ID})));
  for(const bad of [{status:'live'},{official:true},{cat:'Lifetime'},{price:-1},{price:1.5},{extra:1},{sellerUid:'b'},{cover:'https://evil.example/x'},{created:Date.now()+1e10}])
    await no(create(seller(),product({path:'files/s/'+'B'.repeat(20),...bad}),'B'.repeat(20)));
  await no(create(seller(),product({path:'files/s/x"><img>'}),'x"><img>'));
});
test('clients cannot approve products or mutate seller records directly',async()=>{
  await create(seller(),product());
  await no(updateDoc(doc(seller().firestore(),'products/'+ID),{status:'live'}));
  // Founder changes must use the audited Admin-SDK callable, not direct client writes.
  await no(updateDoc(doc(boss().firestore(),'products/'+ID),{status:'live'}));
  await no(setDoc(doc(buyer().firestore(),'sellers/b@x.com'),{added:1}));
  await no(setDoc(doc(boss().firestore(),'sellers/b@x.com'),{added:1}));
});
test('clients can never write purchases or orders',async()=>{
  for(const who of [buyer(),seller(),boss()]){
    await no(setDoc(doc(who.firestore(),'purchases/b_p'),{uid:'b'}));
    await no(setDoc(doc(who.firestore(),'orders/o'),{uid:'b'}));
  }
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'purchases/b_p'),{uid:'b',sellerUid:'s'}));
  await yes(getDoc(doc(buyer().firestore(),'purchases/b_p')));
  await yes(getDoc(doc(seller().firestore(),'purchases/b_p')));
  await no(getDoc(doc(as('z','z@x.com').firestore(),'purchases/b_p')));
});
test('tickets cannot be faked',async()=>{
  const send=t=>addDoc(collection(buyer().firestore(),'tickets'),{uid:'b',email:'b@x.com',text:'help',createdAt:Date.now(),...t});
  await yes(send({}));await no(send({email:OWNER}));await no(send({uid:'s'}));await no(send({text:'x'.repeat(1001)}));
});
test('paid files: sellers upload once, nobody reads them directly',async()=>{
  const put=(who,path,meta)=>uploadBytes(ref(who.storage(),path),new Uint8Array([1,2,3]),meta);
  const zip={contentDisposition:'attachment; filename="a.zip"'};
  await no(put(buyer(),'files/b/'+ID,zip));
  await no(put(seller(),'files/s/'+ID,{contentDisposition:'attachment; filename="a.exe"'}));
  await yes(put(seller(),'files/s/'+ID,zip));
  await no(put(seller(),'files/s/'+ID,zip));
  for(const who of [seller(),buyer(),boss()])await no(getBytes(ref(who.storage(),'files/s/'+ID)));
  await yes(put(seller(),'covers/s/'+ID,{contentType:'image/png'}));
  await no(put(seller(),'covers/s/'+ID,{contentType:'image/png'}));
  await no(put(seller(),'covers/s/x',{contentType:'image/svg+xml'}));
});
