import { createApp } from '../../server.mjs';

export async function startTestApp(db, options){
  const server=createApp(db,options);
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{
      server.off('error',reject);
      resolve();
    });
  });
  const base=`http://127.0.0.1:${server.address().port}`;

  async function request(path,method='GET',body,cookie='',headers={}){
    const response=await fetch(base+'/api'+path,{
      method,
      headers:{
        ...(body===undefined?{}:{'content-type':'application/json'}),
        ...(cookie?{cookie}:{}),
        ...headers,
      },
      body:JSON.stringify(body),
    });
    return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||''};
  }

  return {base,request,close:()=>new Promise(resolve=>server.close(resolve))};
}
