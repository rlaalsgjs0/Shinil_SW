import {captureProgressHistory,handleProjectAnalysis} from './server/project-analysis.mjs';
import {handleSearch} from './server/search.mjs';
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
import { createDemoSessions } from './server/demo.mjs';

const projectHandlers=[handleProjects,handleSchedules,handleTasks,handleMeetings,handleActivity,handleSearch,handleProjectAnalysis];
const publicFiles=new Set(['index.html','app.js','calendar.js','config.js','style.css','fonts/PretendardVariable.woff2','shared/availability.js','shared/fullcalendar-recurrence.js','shared/fullcalendar-gaps.js','shared/ui.js','shared/transient-ui.js','shared/feedback.js','shared/layout-metrics.js','shared/theme.js','shared/project-search.js','shared/notification-types.js','shared/project-analysis.js','features/project-analysis.js','features/meeting-collaboration.js','view.js','features/access.js','features/search.js','features/project-management.js','features/schedule.js','features/meetings.js','features/team-overview.js','features/notices.js','features/tasks.js','features/dashboard/index.js','features/dashboard/layout.js','features/dashboard/charts.js','navigation.js','shared/meeting-recommendation.js','shared/date-fns-overlap.js','shared/cal-slot-engine.js','shared/cal-common-availability.js','shared/schedule-insights.js']);
const contentTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2'};

const previewFiles=new Set(["ui/workspace.html","ui/settings.mjs","ui/access.mjs","ui/activity.mjs","ui/design.css","ui/shell.css","ui/workspace.mjs","ui/dashboard.mjs","ui/schedule.mjs","ui/meetings.mjs","ui/tasks.mjs","ui/dialog.mjs","ui/legacy-client.mjs","ui/project-data.mjs","ui/live-overview.mjs","dashboard/geometry.mjs","scheduling/ranges.mjs","scheduling/recommend.mjs","tasks/workflow.mjs"]);
function servePublic(path,res){
  if(path.startsWith('/synthesis/')){
    const file=path.slice('/synthesis/'.length);
    if(!previewFiles.has(file))fail(404,'파일을 찾을 수 없습니다.');
    const data=readFileSync(new URL('./synthesis/'+file,import.meta.url));
    res.writeHead(200,{'content-type':file.endsWith('.mjs')?'text/javascript; charset=utf-8':contentTypes[extname(file)],'cache-control':'no-store','x-content-type-options':'nosniff'});
    return res.end(data);
  }
  if(path.startsWith('/api/'))fail(404,'요청을 찾을 수 없습니다.');
  const file=(path==='/'||path==='/demo')?'index.html':path.slice(1);
  if(!publicFiles.has(file))fail(404,'파일을 찾을 수 없습니다.');
  const data=readFileSync(new URL(`./public/${file}`,import.meta.url));
  res.writeHead(200,{'content-type':contentTypes[extname(file)],'cache-control':'no-cache'});
  return res.end(data);
}

export function createApp(db=openDb(),{trustedProxyIp=process.env.TRUSTED_PROXY_IP,dueReminderIntervalMs=60_000,betaCode=process.env.TEAMTIME_BETA_CODE,requireBetaCode=process.env.TEAMTIME_REQUIRE_BETA_CODE==='1',publicOrigin=process.env.TEAMTIME_PUBLIC_ORIGIN}={}){
  const rate=createRateLimiter(trustedProxyIp);
  const betaEnabled=requireBetaCode||Boolean(betaCode);
  const projectAccess={required:betaEnabled,code:betaCode};
  const demos=createDemoSessions();
  const server=http.createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost'),method=req.method;
      const demoRequest=url.pathname.startsWith('/demo/api/');
      const path=demoRequest?url.pathname.slice('/demo'.length):url.pathname;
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
        if(origin&&origin!==publicOrigin&&URL.parse(origin)?.host!==req.headers.host)fail(403,'요청 출처를 확인할 수 없습니다.');
      }
      const b=await readBody(req);
      let requestDb=db;
      if(demoRequest){
        if(method==='POST'&&path==='/api/start')return demos.start(req,res,rate,b.reset===true);
        const demo=demos.read(req);
        if(!demo&&method==='GET'&&path==='/api/me')return json(res,200,null);
        if(!demo)fail(401,'시연 시간이 종료됐습니다. 시연을 다시 열어 주세요.');
        if(path!=='/api/me'&&!path.startsWith('/api/projects/'))fail(404,'시연에서 사용할 수 없는 요청입니다.');
        requestDb=demo.db;
        // Reuse project authorization with the demo credential and isolated database.
        req.headers.cookie=`tt_session=${demo.token}`;
      }
      if(handleAccess({db:requestDb,req,res,path,method,b,rate,projectAccess}))return;
      const projectMatch=path.match(/^\/api\/projects\/([^/]+)(?:\/(.*))?$/);
      if(!projectMatch)return servePublic(path,res);
      const [,projectId,suffix='']=projectMatch;
      const m=needMember(requestDb,req,projectId);
      const p=one(requestDb,'SELECT * FROM projects WHERE id=?',projectId);
      if(!p)fail(404,'프로젝트를 찾을 수 없습니다.');
      const context={db:requestDb,res,method,projectId,suffix,m,p,b,query:url.searchParams};
      for(const handler of projectHandlers){
        const handled=handler(context);
        if(handled instanceof Promise?await handled:handled)return;
      }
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
    try{captureProgressHistory(db);}
    catch(error){console.error('진행률 기록에 실패했습니다.',error);}
  }
  server.on('listening',()=>{
    runDueReminders();
    reminderTimer=setInterval(runDueReminders,dueReminderIntervalMs).unref();
  });
  server.on('close',()=>{clearInterval(reminderTimer);demos.close();});
  return server;
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const port=Number(process.env.PORT||3000);
  createApp().listen(port,()=>console.log(`팀타임: http://localhost:${port}`));
}
