// Only this application's generic shell; never cache private data or OAuth responses.
const CACHE='home-twin-pages-shell-v3',BASE=new URL('./',self.location.href);
const SHELL=['','index.html','style.css','pages.js','renderer.js','workflow.js','google-auth.js','drive-storage.js','cloud-home.js','cloud-utils.js','design.js','design-studio.js','agent-mailbox.js','pages-config.json','pages.webmanifest','icon.svg','icon-192.png','icon-512.png'].map(p=>new URL(p,BASE).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('home-twin-pages-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||!SHELL.includes(e.request.url))return;e.respondWith(fetch(e.request).catch(async()=>await caches.match(e.request.url)||Response.error()));});
