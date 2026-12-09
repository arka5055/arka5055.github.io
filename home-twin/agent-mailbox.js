// A durable private handoff; execution requires an independently authorized agent.
import {digest} from './cloud-home.js';
const hashJSON=v=>digest(new Blob([JSON.stringify(v)]));
export function createAgentMailbox({store,home}){
 async function requestReconstruction(){
  const c=(await home.catalog()).value,m=(await store.readJSON('models/'+c.current+'.json'))?.value;
  if(!m)throw Error('Missing active model');
  const pending=c.photos.filter(p=>p.status==='pending');
  if(!pending.length)throw Error('No pending evidence');
  const path='workflow/agent-request.json',old=await store.readJSON(path),baseDigest=await hashJSON(m);
  const evidence=pending.map(p=>({id:p.id,file:p.file,room:p.room}));
  if(old?.value?.base_version===c.current&&old.value.base_digest===baseDigest&&JSON.stringify(old.value.evidence)===JSON.stringify(evidence))return old.value;
  const req={schema:1,id:crypto.randomUUID(),kind:'reconstruct',base_version:c.current,base_digest:baseDigest,evidence,created_at:new Date().toISOString()};
  // Provision response record so the browser OAuth client owns it before another agent updates it.
  const response=await store.readJSON('workflow/agent-response.json');
  if(!response)await store.writeJSON('workflow/agent-response.json',null,{expectedVersion:null});
  await store.writeJSON(path,req,{expectedVersion:old?.version??null});return req;
 }
 async function stageResponse(){
  const req=(await store.readJSON('workflow/agent-request.json'))?.value,r=(await store.readJSON('workflow/agent-response.json'))?.value;
  if(!req||!r)throw Error('No agent response yet');
  if(r.request_id!==req.id||r.base_version!==req.base_version||r.base_digest!==req.base_digest)throw Error('Stale or mismatched response');
  if(r.status!=='ready')throw Error(String(r.reason||'Agent has not completed this request').slice(0,500));
  const c=(await home.catalog()).value,m=(await store.readJSON('models/'+c.current+'.json'))?.value;
  if(c.current!==req.base_version||!m||await hashJSON(m)!==req.base_digest)throw Error('Actual model changed; request again');
  if(!r.model?.source_images?.some(n=>req.evidence.some(p=>p.file===n)))throw Error('Response does not address requested evidence');
  return home.post('/proposal',{base_version:req.base_version,model:r.model});
 }
 return {requestReconstruction,stageResponse};
}
