// node tests/files.test.mjs  (fake storage and database: tests the function's access logic only)
import fs from'node:fs';import os from'node:os';import assert from'node:assert';
const src=fs.readFileSync(new URL('../netlify/functions/files.mjs',import.meta.url),'utf8').replace("import{getStore}from'@netlify/blobs';","const getStore=()=>globalThis.store;");
const tmp=os.tmpdir()+'/files-under-test.mjs';fs.writeFileSync(tmp,src);
const {default:fn}=await import('file://'+tmp);
const data=new Map();globalThis.store={set:async(k,v,o)=>data.set(k,{data:v,metadata:o.metadata}),getWithMetadata:async k=>data.get(k)||null};
let status='verified';
globalThis.fetch=async(u,o)=>{const who=o.headers.authorization;const ok=u.includes('/admins/')?who.includes(btoa('{"user_id":"boss"}')):who.includes('buyer');return{ok,json:async()=>({fields:{status:{stringValue:status},file:{stringValue:'a.zip'}}})}};
const call=(path,token,method='GET')=>fn(new Request('http://x/api/files'+path,{method,headers:token?{authorization:'Bearer '+token}:{},body:method=='POST'?'hi':undefined})).then(r=>r.status);
const boss='h.'+btoa('{"user_id":"boss"}')+'.s',other='h.'+btoa('{"user_id":"x"}')+'.s';
assert.equal(await call('?order=1'),401);
assert.equal(await call('?key=a.zip',other,'POST'),403);
assert.equal(await call('?key=../a',boss,'POST'),400);
assert.equal(await call('?key=a.zip&part=0&parts=1',boss,'POST'),200);
assert.equal(await call('?order=1','stranger'),403);
assert.equal(await call('?order=1','buyer'),200);
status='pending';assert.equal(await call('?order=1','buyer'),403);
console.log('7 access checks passed');
