import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb } from './db.mjs';
import { createRateLimiter, handleAccess, needMember } from './server/auth.mjs';
import { handleProjects } from './server/projects.mjs';
import { handleSchedules } from './server/schedules.mjs';
import { handleTasks } from './server/tasks.mjs';
import { handleMeetings } from './server/meetings.mjs';
import { generateDueReminders, handleActivity } from './server/activity.mjs';
import { fail, json, readBody } from './server/http.mjs';
import { one } from './server/storage.mjs';

const projectHandlers=[handleProjects,handleSchedules,handleTasks,handleMeetings,handleActivity];
const publicFiles=new Set(['index.html','app.js','calendar.js','config.js','style.css','shared/availability.js','view.js','features/access.js','features/schedule.js','features/meetings.js','features/tasks.js','demo.html','demo.js','navigation.js','shared/meeting-recommendation.js']);
const contentTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};

function servePublic(path,res){
  if(path.startsWith('/api/'))fail(404,'요청을 찾을 수 없습니다.');
  const file=path==='/'?'index.html':path==='/demo'?'demo.html':path.slice(1);
  if(!publicFiles.has(file))fail(404,'파일을 찾을 수 없습니다.');
  const data=readFileSync(new URL(`./public/${file}`,import.meta.url));
  res.writeHead(200,{'content-type':contentTypes[extname(file)],'cache-control':'no-cache'});
  return res.end(data);
}

export function createApp(db=openDb(),{trustedProxyIp=process.env.TRUSTED_PROXY_IP,dueReminderIntervalMs=60_000,betaCode=process.env.TEAMTIME_BETA_CODE,requireBetaCode=process.env.TEAMTIME_REQUIRE_BETA_CODE==='1'}={}){
  const rate=createRateLimiter(trustedProxyIp);
  const betaEnabled=requireBetaCode||Boolean(betaCode);
  const projectAccess={required:betaEnabled,code:betaCode};
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method;
      if(method==='GET'&&path==='/healthz'){
        try{
          one(db,'SELECT id FROM projects LIMIT 1');
          return json(res,200,{ok:true});
        }catch{
          return json(res,503,{ok:false});
        }
      }
      if(path.startsWith('/api/')&&method!=='GET'){
        const origin=req.headers.origin;
        if(origin&&new URL(origin).host!==req.headers.host)fail(403,'요청 출처를 확인할 수 없습니다.');
      }
      const b=await readBody(req);
      if(handleAccess({db,req,res,path,method,b,rate,projectAccess}))return;
      const projectMatch=path.match(/^\/api\/projects\/([^/]+)(?:\/(.*))?$/);
      if(!projectMatch)return servePublic(path,res);
      const [,projectId,suffix='']=projectMatch;
      const m=needMember(db,req,projectId);
      const p=one(db,'SELECT * FROM projects WHERE id=?',projectId);
      if(!p)fail(404,'프로젝트를 찾을 수 없습니다.');
      const context={db,res,method,projectId,suffix,m,p,b,query:url.searchParams};
      for(const handler of projectHandlers)if(handler(context))return;
      fail(404,'요청을 찾을 수 없습니다.');
    }catch(error){
      const status=error.status||500;
      json(res,status,{error:status===500?'서버 오류가 발생했습니다.':error.message,...error.extra});
      if(status===500)console.error(error);
    }
  });
  let reminderTimer;
  function runDueReminders(){
    try{generateDueReminders(db);}
    catch(error){console.error('마감 알림 생성에 실패했습니다.',error);}
  }
  server.on('listening',()=>{
    runDueReminders();
    reminderTimer=setInterval(runDueReminders,dueReminderIntervalMs).unref();
  });
  server.on('close',()=>clearInterval(reminderTimer));
  return server;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const port=Number(process.env.PORT||3000);
  createApp().listen(port,()=>console.log(`팀타임: http://localhost:${port}`));
}
