const test=require('node:test'),assert=require('node:assert'),{handler,isOwner,validEmail}=require('../netlify/functions/api');
test('only the two verified owners',()=>{for(const e of ['prototypeofficial12ka4@gmail.com','oxdevsteam@gmail.com']){assert(isOwner({email:e,email_verified:true}));assert(!isOwner({email:e,email_verified:false}))}assert(!isOwner({email:'x@gmail.com',email_verified:true}))});
test('email validation',()=>{assert(validEmail('a@b.co'));for(const e of ['','a','a@b','a@b.co\r\nBcc: x@y.co'])assert(!validEmail(e))});
test('rejects GET and bad webhook',async()=>{assert.equal((await handler({httpMethod:'GET',headers:{}})).statusCode,405);assert.equal((await handler({httpMethod:'POST',headers:{},queryStringParameters:{action:'webhook'}})).statusCode,401)});
