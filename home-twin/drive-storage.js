// Drive storage for the Pages build. No credentials, tokens, or private data persisted here.
// The caller supplies an in-memory OAuth access token with the drive.file scope.
const API='https://www.googleapis.com/drive/v3';
const UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
const FOLDER='application/vnd.google-apps.folder';
const quote=s=>"'"+String(s).replaceAll("\\","\\\\").replaceAll("'","\\'")+"'";
export function storageName(path){
 if(typeof path!=='string'||!(/^(catalog\.json|workflow\/(?:draft|agent-request|agent-response)\.json|(?:photos|models|previews|designs)\/[A-Za-z0-9][A-Za-z0-9_.-]*)$/.test(path)))throw Error('Invalid storage path');
 return encodeURIComponent(path);
}
export function createDriveStorage({getToken,fetcher=globalThis.fetch}){
 let root;
 async function request(url,options={}){
  const token=await getToken();
  if(!token)throw Error('Google sign-in required');
  const r=await fetcher(url,{...options,cache:'no-store',headers:{...options.headers,Authorization:'Bearer '+token}});
  if(!r.ok){if(r.status===401)throw Error('Google session expired; sign in again');throw Error('Drive request failed ('+r.status+')');}
  return r;
 }
 async function list(q){
  const files=[];let pageToken;
  do{
   const params=new URLSearchParams({q:"trashed = false and "+q,fields:'nextPageToken,files(id,name,mimeType,version)',pageSize:'100'});
   if(pageToken)params.set('pageToken',pageToken);
   const result=await (await request(API+'/files?'+params)).json();
   files.push(...(result.files||[]));pageToken=result.nextPageToken;
  }while(pageToken);
  return files;
 }
 function unique(files){if(files.length>1)throw Error('Duplicate Drive records; resolve before continuing');return files[0]||null;}
 async function open(){
  const q="mimeType = "+quote(FOLDER)+" and 'root' in parents and appProperties has { key='homeTwinStore' and value='v1' }";
  const existing=unique(await list(q));
  if(existing){root=existing.id;return root;}
  const r=await request(API+'/files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Home Twin private data',mimeType:FOLDER,appProperties:{homeTwinStore:'v1'}})});
  root=(await r.json()).id;return root;
 }
 async function find(path){
  if(!root)throw Error('Open private Drive storage first');
  return unique(await list(quote(root)+" in parents and name = "+quote(storageName(path))));
 }
 async function read(path){
  const file=await find(path);if(!file)return null;
  const response=await request(API+'/files/'+encodeURIComponent(file.id)+'?alt=media');
  return {blob:await response.blob(),version:file.version,id:file.id};
 }
 async function write(path,blob,{expectedVersion,immutable=false}={}){
  const name=storageName(path);if(!(blob instanceof Blob))throw Error('Expected Blob');
  const existing=await find(path);
  if(existing&&immutable)throw Error('Immutable record already exists');
  if(expectedVersion!==undefined&&String(existing?.version??null)!==String(expectedVersion))throw Error('Storage changed; reload before writing');
  if(existing&&expectedVersion===undefined)throw Error('Existing record requires an explicit version');
  const meta=existing?{name}:{name,parents:[root]};
  const boundary='home-twin-'+globalThis.crypto.randomUUID();
  const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: '+(blob.type||'application/octet-stream')+'\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
  const url=UPLOAD+(existing?'/'+encodeURIComponent(existing.id):'')+'?uploadType=multipart&fields=id,version';
  return (await request(url,{method:existing?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();
 }
 async function readJSON(path){const record=await read(path);return record?{value:JSON.parse(await record.blob.text()),version:record.version}:null;}
 const writeJSON=(path,value,options)=>write(path,new Blob([JSON.stringify(value)],{type:'application/json'}),options);
 return {open,find,read,write,readJSON,writeJSON,close:()=>{root=undefined;}};
}
// Version checks detect stale reads, not atomic compare-and-swap. Single writer only.
