// Separate IndexedDB queue for each signed-in Drive folder.
export function createCloudQueue(folder){
 let dbPromise;
 function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('home-twin-cloud-'+folder,1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id',autoIncrement:true});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function tx(mode,operation){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('photos',mode),r=operation(t.objectStore('photos'));t.oncomplete=()=>resolve(r.result);t.onabort=t.onerror=()=>reject(t.error||r.error);});}
 return {list:()=>tx('readonly',s=>s.getAll()),add:(file,room)=>tx('readwrite',s=>s.add({file,name:file.name,room})),remove:id=>tx('readwrite',s=>s.delete(id)),clear:()=>tx('readwrite',s=>s.clear())};
}
// Stored ZIP (no compression), UTF-8 names, CRC32; compatible with standard extractors.
export async function taskZip(files){
 const chunks=[],central=[];let offset=0,centralSize=0;
 const bytes=(n)=>new Uint8Array(n),view=b=>new DataView(b.buffer),encoder=new TextEncoder();
 function crc32(b){let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
 if(files.length>65535)throw Error('Too many files');
 for(const [path,blob] of files){
  const name=encoder.encode(path),data=new Uint8Array(await blob.arrayBuffer()),crc=crc32(data);
  if(offset+data.length>500*1024*1024)throw Error('Task exceeds 500 MB');
  const h=bytes(30),v=view(h);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);
  const c=bytes(46),w=view(c);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);
  chunks.push(h,name,data);central.push(c,name);centralSize+=c.length+name.length;offset+=h.length+name.length+data.length;
 }
 const end=bytes(22),e=view(end);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...chunks,...central,end],{type:'application/zip'});
}
