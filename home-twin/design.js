// Design branches are hypothetical; never write the actual catalog or model.
const copy=x=>structuredClone(x), validColor=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
export function applyDesignEdit(objects,indices,edit){
 if(!Array.isArray(indices)||!indices.length||indices.some(i=>!Number.isInteger(i)||i<0||i>=objects.length))throw Error('Select valid objects first');
 const selected=new Set(indices);
 if(edit.type==='remove')return objects.filter((_,i)=>!selected.has(i)).map(copy);
 if(edit.type==='color'&&!validColor(edit.color))throw Error('Invalid color');
 if(edit.type==='move'&&(!Array.isArray(edit.delta)||edit.delta.length!==3||edit.delta.some(n=>!Number.isFinite(n)||Math.abs(n)>20)))throw Error('Invalid translation');
 if(!['color','move'].includes(edit.type))throw Error('Unknown edit');
 return objects.map((o,i)=>{const next=copy(o);if(!selected.has(i))return next;if(edit.type==='color')next.color=edit.color;else next.v=next.v.map(v=>v.map((x,j)=>x+edit.delta[j]));return next;});
}
export function createDesign(base){
 if(!base||!Array.isArray(base.objects))throw Error('Base model required');
 return {schema:1,id:crypto.randomUUID(),name:'New design',baseVersion:base.version,createdAt:new Date().toISOString(),revisions:[copy(base.objects)],cursor:0};
}
export function revise(design,indices,edit){
 const next=applyDesignEdit(design.revisions[design.cursor],indices,edit);
 if(!next.length)throw Error('A design must retain at least one object');
 return {...design,revisions:[...design.revisions.slice(0,design.cursor+1),next],cursor:design.cursor+1};
}
export function stepDesign(design,delta){return {...design,cursor:Math.max(0,Math.min(design.revisions.length-1,design.cursor+delta))};}
export function validateDesign(d,base){
 if(!d||d.schema!==1||typeof d.name!=='string'||d.baseVersion!==base.version||!Array.isArray(d.revisions)||!d.revisions.length||!Number.isInteger(d.cursor)||d.cursor<0||d.cursor>=d.revisions.length)throw Error('Invalid design branch');
 if(JSON.stringify(d.revisions[0])!==JSON.stringify(base.objects))throw Error('Design base mismatch');
 for(const objects of d.revisions){if(!Array.isArray(objects)||!objects.length)throw Error('Invalid revision');for(const o of objects){if(!o||!validColor(o.color)||typeof o.name!=='string'||!Array.isArray(o.v)||!o.v.length||!o.v.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||!Array.isArray(o.f)||!o.f.length||!o.f.every(f=>Array.isArray(f)&&f.length===3&&f.every(i=>Number.isInteger(i)&&i>=0&&i<o.v.length)))throw Error('Invalid design geometry');}}
 return d;
}
