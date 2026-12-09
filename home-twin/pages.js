import {createRenderer} from './renderer.js';
import {createGoogleAuth} from './google-auth.js';
import {createDriveStorage} from './drive-storage.js';
import {createCloudHome,validateModel} from './cloud-home.js';
import {createCloudQueue,taskZip} from './cloud-utils.js';
import {setupWorkflow} from './workflow.js';
import {createAgentMailbox} from './agent-mailbox.js';
import {setupDesignStudio} from './design-studio.js';
const $=id=>document.getElementById(id),fail=e=>$('error').textContent=e.message;
const config=await fetch('./pages-config.json',{cache:'no-store'}).then(r=>r.json()).catch(()=>({}));
const auth=createGoogleAuth(config.clientId||''),store=createDriveStorage({getToken:auth.getToken}),home=createCloudHome(store);
const mailbox=createAgentMailbox({store,home});
let queue,catalog,renderer,busy=false,ready=false,urls=[],modelUrls=[],generation=0,activeFolder;
function revoke(list){for(const url of list.splice(0))URL.revokeObjectURL(url);}
function reset(){studio.reset();generation++;ready=false;catalog=null;revoke(urls);revoke(modelUrls);$('privateApp').hidden=true;$('importPanel').hidden=true;$('version').textContent='Home Twin';$('photos').replaceChildren();$('notes').replaceChildren();$('versions').replaceChildren();$('coverage').replaceChildren();$('rooms').replaceChildren();$('draftNotes').replaceChildren();$('draftSummary').textContent='';$('taskStatus').textContent='';$('proposalStatus').textContent='';$('uploadStatus').textContent='';$('localQueue').textContent='';$('error').textContent='';$('room').value='';$('files').value='';$('camera').value='';$('proposalFile').value='';$('backup').value='';$('selection').textContent='';$('fallback').removeAttribute('src');$('glb').removeAttribute('href');$('plan').removeAttribute('href');$('canvas').hidden=true;$('draft').hidden=true;queue=null;activeFolder=null;}
async function media(path,list=urls){const g=generation,r=await store.read(path);if(!r||g!==generation||!auth.getToken())throw Error('Private file unavailable');const url=URL.createObjectURL(r.blob);list.push(url);return url;}
const get=async path=>{if(path==='/api/reconstruction/status')return home.status();const r=await store.readJSON(path.replace(/^\/data\//,''));if(!r)throw Error('Private file missing');return r.value;};
function tab(id){for(const x of ['model','design','gallery','integrate','history'])$(x).hidden=x!==id;for(const b of document.querySelectorAll('[data-tab]'))b.setAttribute('aria-selected',String(b.dataset.tab===id));if(id==='model')renderer?.draw();if(id==='design')studio.refresh().catch(fail);if(id==='integrate')workflow.refresh().catch(fail);}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>renderer?.view(...b.dataset.view.split(',').map(Number));
async function loadModel(version){revoke(modelUrls);const m=validateModel(await get('/data/models/'+version+'.json')),v=catalog.versions.find(x=>x.version===version);$('version').textContent='V'+version;$('count').textContent=m.objects.length;
 for(const [id,path] of [['glb',v.glb?'models/'+version+'.glb':null],['plan',v.plan?'previews/'+v.plan:null],['fallback',v.preview?'previews/'+v.preview:null]]){const el=$(id);el.hidden=!path;el.removeAttribute(id==='fallback'?'src':'href');if(path)try{el[id==='fallback'?'src':'href']=await media(path,modelUrls);}catch(e){el.hidden=true;}}
 $('notes').replaceChildren(...m.notes.map(n=>{const li=document.createElement('li');li.textContent=n;return li;}));
 try{renderer??=createRenderer($('canvas'),$('zoom'));$('canvas').hidden=false;renderer.load(m.objects);$('fallback').hidden=true;}catch(e){$('canvas').hidden=true;$('renderStatus').textContent='WebGL unavailable';}}
async function refreshCatalog(load=false){const g=generation;catalog=(await home.catalog()).value;revoke(urls);$('photosCount').textContent=catalog.photos.length;$('pending').textContent=catalog.photos.filter(p=>p.status==='pending').length;
 $('photos').replaceChildren();$('coverage').replaceChildren();$('rooms').replaceChildren();$('versions').replaceChildren();const counts=new Map();
 for(const p of catalog.photos){const room=p.room||'לא משויך',n=counts.get(room)||[0,0];n[0]++;if(p.status==='pending')n[1]++;counts.set(room,n);const f=document.createElement('figure'),im=document.createElement('img'),cap=document.createElement('figcaption');im.alt=p.label;cap.textContent=p.label+' · '+room+' · '+p.status;f.append(im,cap);$('photos').append(f);try{im.src=await media('photos/'+(p.preview||p.file));}catch(e){im.alt='Preview unavailable';}if(g!==generation)return;}
 for(const [room,n] of counts){const row=document.createElement('div'),opt=document.createElement('option');row.textContent=room+' · '+n[0]+' תמונות · '+n[1]+' ממתינות';opt.value=room;$('coverage').append(row);$('rooms').append(opt);}
 for(const v of [...catalog.versions].reverse()){const b=document.createElement('button');b.textContent='V'+v.version+(v.version===catalog.current?' (פעילה)':'');b.onclick=()=>loadModel(v.version).then(()=>tab('model')).catch(fail);$('versions').append(b);}
 if(load)await loadModel(catalog.current);}
const studio=setupDesignStudio({store,getBase:async v=>validateModel(await get('/data/models/'+(v||catalog.current)+'.json'))});
const workflow=setupWorkflow({get,refreshCatalog,rendererFactory:createRenderer,post:home.post});
async function locked(fn){if(busy)return;busy=true;$('signOut').disabled=true;$('signIn').disabled=true;try{await fn();}catch(e){fail(e);}finally{busy=false;$('signOut').disabled=false;$('signIn').disabled=false;}}
async function queueCount(){if(queue)$('localQueue').textContent=(await queue.list()).length+' תמונות בתור המקומי';}
async function flush(){if(!ready||!queue||!auth.getToken())return;let n=0;for(const item of await queue.list()){await home.addPhoto(item);await queue.remove(item.id);n++;}await queueCount();if(n)await refreshCatalog();$('uploadStatus').textContent=n+' תמונות סונכרנו';}
async function activate(){const c=await store.readJSON('catalog.json');if(!c){$('importPanel').hidden=false;return;}ready=true;$('privateApp').hidden=false;$('importPanel').hidden=true;await refreshCatalog(true);await queueCount();tab('model');}
$('signIn').onclick=()=>locked(async()=>{await auth.signIn();reset();store.close();activeFolder=await store.open();queue=createCloudQueue(activeFolder);$('signOut').hidden=false;$('signIn').hidden=true;$('authStatus').textContent='Google Drive connected';await activate();});
$('signOut').onclick=()=>locked(async()=>{reset();store.close();$('signIn').hidden=false;$('signOut').hidden=true;$('authStatus').textContent='Signed out';await auth.signOut();location.reload();});
$('importData').onclick=()=>locked(async()=>{if(!activeFolder)throw Error('Sign in first');const files=[...$('backup').files];await home.importDirectory(files);await activate();});
$('upload').onclick=()=>locked(async()=>{if(!ready||!queue)throw Error('Sign in first');const room=$('room').value.trim(),files=[...$('files').files,...$('camera').files];if(!room||!files.length)throw Error('Choose a room and photos');for(const file of files){if(!file.size||file.size>20*1024*1024)throw Error('Maximum photo size: 20 MB');await queue.add(file,room);}$('files').value='';$('camera').value='';await queueCount();await flush();});
$('retry').onclick=()=>locked(flush);$('clearQueue').onclick=()=>locked(async()=>{if(queue&&confirm('למחוק את כל התמונות הממתינות מהמכשיר?')){await queue.clear();await queueCount();}});
$('requestAgent').onclick=()=>locked(async()=>{await mailbox.requestReconstruction();$('agentStatus').textContent='משימה נשמרה. ממתינה לסוכן מורשה.';});
$('checkAgent').onclick=()=>locked(async()=>{await mailbox.stageResponse();await workflow.refresh();$('agentStatus').textContent='הצעה מוכנה לבדיקה.';});
$('exportTask').onclick=e=>{e.preventDefault();locked(async()=>{const zip=await taskZip(await home.taskFiles()),url=URL.createObjectURL(zip);urls.push(url);const a=document.createElement('a');a.href=url;a.download='home-twin-task.zip';a.click();});};
function connection(){$('connection').textContent=navigator.onLine?'מחובר לרשת':'ללא חיבור לרשת';}
window.addEventListener('online',connection);window.addEventListener('offline',connection);connection();
if(!config.clientId)$('authStatus').textContent='Google OAuth client configuration required';
if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./pages-sw.js').catch(()=>{});
