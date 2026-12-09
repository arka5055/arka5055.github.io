// Cloud data operations; all files remain in the user's private Drive.
const version=/^\d+\.\d+(?:\.\d+)?$/, name=/^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const requireThat=(x,m)=>{if(!x)throw Error(m)};
const canonical=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export const digest=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
export function validateModel(m){
 requireThat(m&&typeof m.version==='string'&&version.test(m.version),'Invalid version');
 requireThat(Array.isArray(m.notes)&&m.notes.length&&m.notes.every(n=>typeof n==='string'&&n.trim()),'Notes required');
 requireThat(Array.isArray(m.source_images)&&m.source_images.length&&m.source_images.every(n=>typeof n==='string'&&name.test(n)),'Invalid sources');
 requireThat(Array.isArray(m.objects)&&m.objects.length,'Empty model');
 for(const o of m.objects){
  requireThat(o&&typeof o.name==='string'&&/^#[0-9a-f]{6}$/i.test(o.color),'Invalid mesh metadata');
  requireThat(Array.isArray(o.v)&&o.v.length&&o.v.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)),'Invalid vertices');
  requireThat(Array.isArray(o.f)&&o.f.length&&o.f.every(f=>Array.isArray(f)&&f.length===3&&f.every(i=>Number.isInteger(i)&&i>=0&&i<o.v.length)),'Invalid triangles');
 }return m;
}
export function checkProposal(c,old,p){
 requireThat(p?.base_version===c.current,'Stale base version');
 const m=validateModel(p.model),sources=new Set(m.source_images);
 requireThat(!c.versions.some(v=>v.version===m.version),'Version exists');
 requireThat([...sources].every(n=>c.photos.some(p=>p.file===n))&&old.source_images.every(n=>sources.has(n)),'Preserve registered evidence');
 requireThat(c.photos.some(p=>p.status==='pending'&&sources.has(p.file)),'Include pending evidence');
 requireThat(canonical(m.objects)!==canonical(old.objects),'No geometry changes');
 return m;
}
export function createCloudHome(store){
 let tail=Promise.resolve();
 function serial(fn){const job=tail.then(fn);tail=job.catch(()=>{});return job;}
 async function record(path){const r=await store.readJSON(path);requireThat(r,'Missing private file: '+path);return r;}
 const catalog=()=>record('catalog.json'),modelPath=v=>'models/'+v+'.json';
 async function immutable(path,blob){
  const old=await store.read(path);
  if(old){requireThat(await digest(old.blob)===await digest(blob),'Conflicting immutable file: '+path);return;}
  await store.write(path,blob,{immutable:true});
 }
 const putJSON=(path,v)=>immutable(path,new Blob([JSON.stringify(v)],{type:'application/json'}));
 async function status(){const {value:c}=await catalog(),d=await store.readJSON('workflow/draft.json');return {current:c.current,pending:c.photos.filter(p=>p.status==='pending').length,draft:d?.value??null};}
 async function addPhoto(item){return serial(async()=>{
  const file=item.file;requireThat(file.size>0&&file.size<=20*1024*1024,'Photo must be 1 byte to 20 MB');
  const b=new Uint8Array(await file.slice(0,40).arrayBuffer()),s=(a,z)=>String.fromCharCode(...b.slice(a,z));
  let ext,mime;
  if(b[0]===255&&b[1]===216&&b[2]===255){ext='jpg';mime='image/jpeg';}
  else if(b[0]===137&&s(1,4)==='PNG'&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10){ext='png';mime='image/png';}
  else if(s(0,4)==='RIFF'&&s(8,12)==='WEBP'){ext='webp';mime='image/webp';}
  else if(s(4,8)==='ftyp'&&/heic|heix|hevc|mif1|msf1/.test(s(8,40))){ext='heic';mime='image/heic';}
  else throw Error('Unsupported image format');
  const id=await digest(file),r=await catalog(),c=r.value;
  if(c.photos.some(p=>p.id===id))return {duplicate:true};
  const photo={id,file:id+'.'+ext,label:String(item.name||'image').split(/[\\/]/).pop().slice(0,160),room:String(item.room||'').slice(0,100),status:'pending'};
  await immutable('photos/'+photo.file,new Blob([file],{type:mime}));
  c.photos.push(photo);await store.writeJSON('catalog.json',c,{expectedVersion:r.version});return {duplicate:false,photo};
 });}
 async function post(path,p){return serial(async()=>{
  const r=await catalog(),c=r.value,d=await store.readJSON('workflow/draft.json'),draft=d?.value,old=(await record(modelPath(c.current))).value;
  const saveDraft=v=>store.writeJSON('workflow/draft.json',v,{expectedVersion:d?.version??null});
  if(path.endsWith('/proposal')){requireThat(!draft,'Review or discard existing draft');const m=checkProposal(c,old,p),id=await digest(new Blob([canonical(p)]));await saveDraft({id,base_version:p.base_version,model:m});return {id};}
  requireThat(draft&&p?.proposal_id===draft.id,'Draft changed');
  if(path.endsWith('/discard')){await saveDraft(null);return {discarded:true};}
  requireThat(path.endsWith('/publish')&&p.reviewed===true,'Explicit review required');
  if(c.current===draft.model.version&&canonical(old)===canonical(draft.model)){await saveDraft(null);return {version:c.current};}
  const m=checkProposal(c,old,draft);await putJSON(modelPath(m.version),m);
  c.versions.push({version:m.version,glb:false});c.current=m.version;
  for(const photo of c.photos)if(m.source_images.includes(photo.file))photo.status='included';
  await store.writeJSON('catalog.json',c,{expectedVersion:r.version});await saveDraft(null);return {version:m.version};
 });}
 async function importDirectory(files){return serial(async()=>{
  requireThat(!await store.readJSON('catalog.json'),'Existing catalog cannot be overwritten');
  const map=new Map();
  for(const f of files){const parts=(f.webkitRelativePath||'').split('/'),idx=parts.lastIndexOf('data'),p=(idx>=0?parts.slice(idx+1):parts.slice(1)).join('/');if(p==='catalog.json'||/^(photos|models|previews)\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(p)){requireThat(!map.has(p),'Duplicate import path');map.set(p,f);}}
  requireThat(map.has('catalog.json'),'Select extracted private data directory');
  const c=JSON.parse(await map.get('catalog.json').text()),required=new Set();
  requireThat(c&&version.test(c.current)&&Array.isArray(c.photos)&&Array.isArray(c.versions)&&c.versions.some(v=>v.version===c.current),'Invalid catalog');
  for(const p of c.photos){requireThat(typeof p.file==='string'&&name.test(p.file)&&/^[a-f0-9]{64}$/i.test(p.id),'Invalid photo record');const path='photos/'+p.file;requireThat(map.has(path)&&await digest(map.get(path))===p.id.toLowerCase(),'Missing or invalid photo: '+p.file);required.add(path);if(p.preview){requireThat(name.test(p.preview),'Invalid preview');required.add('photos/'+p.preview);}}
  for(const v of c.versions){requireThat(typeof v.version==='string'&&version.test(v.version),'Invalid version');const path=modelPath(v.version);requireThat(map.has(path),'Missing '+path);const m=validateModel(JSON.parse(await map.get(path).text()));requireThat(m.version===v.version&&m.source_images.every(n=>c.photos.some(p=>p.file===n)),'Invalid model references');required.add(path);if(v.glb)required.add('models/'+v.version+'.glb');for(const k of ['preview','plan'])if(v[k]){requireThat(name.test(v[k]),'Invalid preview');required.add('previews/'+v[k]);}}
  for(const p of required)requireThat(map.has(p),'Missing '+p);
  for(const p of required)await immutable(p,map.get(p));
  await store.writeJSON('catalog.json',c,{expectedVersion:null});return {photos:c.photos.length,versions:c.versions.length};
 });}
 async function taskFiles(){const {value:c}=await catalog(),m=(await record(modelPath(c.current))).value,pending=c.photos.filter(p=>p.status==='pending');requireThat(pending.length,'No pending photos');const sources=new Set([...m.source_images,...pending.map(p=>p.file)]),photos=c.photos.filter(p=>sources.has(p.file));const files=[['task.json',new Blob([JSON.stringify({schema_version:1,base_version:c.current,pending,photos,instructions:'Return proposal JSON; preserve prior evidence and document uncertainty. Never publish directly.'})])],['current-model.json',new Blob([JSON.stringify(m)])]];for(const p of photos){const r=await store.read('photos/'+p.file);requireThat(r,'Missing photo');files.push(['photos/'+p.file,r.blob]);}return files;}
 return {catalog,status,addPhoto,post,importDirectory,taskFiles};
}
