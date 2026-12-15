// Cache public app files only. Never store account, financial, CSV or API responses.
const scope=self.registration.scope;
const prefix='farmtrack-pwa:'+scope+':';
const cacheName=prefix+'v10';
const shell=['index.html','dashboard.html','lands.html','tracker.html','profit.html','reports.html','style.css','index.js','dashboard.js'];
const urls=new Set(shell.map(file=>new URL(file,scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll([...urls])).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>(key.startsWith(prefix)&&key!==cacheName)||/^farmtrack-pwa-v[0-9]+$/.test(key)).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.search||url.hash)return;
  const asset=url.href===scope?new URL('index.html',scope).href:url.href;
  if(!urls.has(asset))return;
  event.respondWith((async()=>{
    try{
      const response=await fetch(event.request);
      if(response.ok||response.status<500)return response;
      return (await caches.match(asset,{cacheName}))||response;
    }catch{
      return (await caches.match(asset,{cacheName}))||Response.error();
    }
  })());
});
