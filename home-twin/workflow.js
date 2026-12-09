// Agent-neutral interface. No reconstruction model or automatic agent is connected.
const $=id=>document.getElementById(id);
export function setupWorkflow({get,refreshCatalog,rendererFactory,post:cloudPost}){
 let state,renderer,shown='draft';
 const status=message=>$('proposalStatus').textContent=message;
 async function post(path,body){if(cloudPost)return cloudPost(path,body);const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const x=await r.json();if(!r.ok)throw Error(x.error||r.status);return x;}
 async function draw(which){if(!state?.draft)return;shown=which;try{const m=which==='current'?await get('/data/models/'+state.current+'.json'):state.draft.model;renderer??=rendererFactory($('draftCanvas'),$('draftZoom'));renderer.load(m.objects);$('draftSummary').textContent=(which==='current'?'מודל נוכחי ':'הצעה ')+m.version+' · '+m.objects.length+' רכיבים';}catch(e){status('לא ניתן להציג את המודל: '+e.message);}}
 async function refresh(){state=await get('/api/reconstruction/status');$('taskStatus').textContent='גרסה פעילה '+state.current+' · '+state.pending+' תמונות ממתינות. '+(state.draft?'הצעה קיימת לבדיקה.':'אין הצעה. סוכן שחזור לא מחובר.');$('draft').hidden=!state.draft;$('reviewed').checked=false;$('publishDraft').disabled=true;if(state.draft){$('draftNotes').replaceChildren(...state.draft.model.notes.map(n=>{const li=document.createElement('li');li.textContent=n;return li;}));await draw('draft');}}
 async function action(fn){try{await fn();}catch(e){status(e.message);}}
 $('refreshTask').onclick=()=>action(refresh);
 $('submitProposal').onclick=()=>action(async()=>{const f=$('proposalFile').files[0];if(!f)throw Error('בחרו קובץ JSON');if(f.size>20*1024*1024)throw Error('קובץ גדול מדי');await post('/api/reconstruction/proposal',JSON.parse(await f.text()));status('הצעה נשמרה לבדיקה. המודל הפעיל לא השתנה.');await refresh();});
 $('showCurrent').onclick=()=>draw('current');$('showDraft').onclick=()=>draw('draft');
 $('reviewed').onchange=()=>$('publishDraft').disabled=!$('reviewed').checked;
 $('publishDraft').onclick=()=>action(async()=>{if(!$('reviewed').checked||!state?.draft)return;await post('/api/reconstruction/publish',{proposal_id:state.draft.id,reviewed:true});status('גרסה חדשה פורסמה.');await refreshCatalog(true);await refresh();});
 $('discardDraft').onclick=()=>action(async()=>{if(!state?.draft||!confirm('לדחות את ההצעה? המודל הפעיל לא ישתנה.'))return;await post('/api/reconstruction/discard',{proposal_id:state.draft.id});status('ההצעה נדחתה.');await refresh();});
 return {refresh};
}
