// Google Identity Services token flow. Client ID is public configuration, never a secret.
const SCOPE='https://www.googleapis.com/auth/drive.file';
export function createGoogleAuth(clientId,{gis=()=>globalThis.google?.accounts?.oauth2}={}){
 let token=null,expires=0,client,pending;
 function getToken(){return Date.now()<expires?token:null;}
 function signIn(){
  if(pending)return pending;
  const oauth=gis();
  if(!oauth||!clientId||!clientId.endsWith('.apps.googleusercontent.com'))return Promise.reject(Error('Configure Google OAuth client and load Google Identity Services first'));
  pending=new Promise((resolve,reject)=>{
   const fail=error=>{token=null;expires=0;reject(Error(error?.message||error?.type||error?.error||'Google authorization failed'));};
   client=oauth.initTokenClient({client_id:clientId,scope:SCOPE,include_granted_scopes:false,callback:response=>{
    if(response.error||!response.access_token)return fail(response);
    if(!String(response.scope||'').split(' ').includes(SCOPE))return fail({message:'Drive file permission was not granted'});
    token=response.access_token;expires=Date.now()+Math.max(0,Number(response.expires_in||0)-60)*1000;resolve(token);
   },error_callback:fail});
   client.requestAccessToken({prompt:'select_account'});
  }).finally(()=>{pending=null;});
  return pending;
 }
 async function signOut(){
  if(pending)throw Error('Wait for sign-in to complete');
  const old=token;token=null;expires=0;
  if(old&&gis())await new Promise(resolve=>gis().revoke(old,resolve));
 }
 return {signIn,signOut,getToken};
}
