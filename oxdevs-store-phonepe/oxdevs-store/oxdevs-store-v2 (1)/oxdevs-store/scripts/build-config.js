// Netlify build step: writes the PUBLIC Firebase web config from environment variables.
// Never add payment keys or service-account credentials here.
const fs=require('fs'),path=require('path');
const map={apiKey:'FIREBASE_API_KEY',authDomain:'FIREBASE_AUTH_DOMAIN',projectId:'FIREBASE_PROJECT_ID',storageBucket:'FIREBASE_STORAGE_BUCKET',appId:'FIREBASE_APP_ID'};
const missing=Object.values(map).filter(v=>!process.env[v]);
if(missing.length){console.error('Missing Netlify environment variables: '+missing.join(', '));process.exit(1)}
const config=Object.fromEntries(Object.entries(map).map(([k,v])=>[k,process.env[v].trim()]));\nconfig.appCheckSiteKey=(process.env.FIREBASE_APP_CHECK_SITE_KEY||'').trim();
fs.writeFileSync(path.join(__dirname,'..','public','firebase-config.json'),JSON.stringify(config,null,2));
console.log('Wrote public/firebase-config.json for project '+config.projectId);
