const tabs=new Set(['dashboard','mine','team','tasks','progress','settings']);
const meetingViews=new Set(['upcoming','past','cancelled']);
const identifier=/^[a-zA-Z0-9-]{1,80}$/;

export function viewFromHash(hash){
 const query=new URLSearchParams(hash.replace(/^#/,''));
 let tab=query.get('tab');
 // The team workspace owns the previous task and progress routes.
 if(tab==='team'&&['tasks','progress'].includes(query.get('section'))&&!query.has('meeting'))tab=query.get('section');
 if(query.has('invite')||!tabs.has(tab))return null;
 const view=query.get('view');
 const route={tab};
 if(tab==='tasks')route.taskView=['mine','board'].includes(view)?view:'all';
 if(tab==='team'){
  route.meetingView=meetingViews.has(view)?view:'upcoming';
  const projectId=query.get('project'),meetingId=query.get('meeting');
  if(identifier.test(projectId??'')&&identifier.test(meetingId??''))Object.assign(route,{projectId,meetingId});
 }
 return route;
}

export function viewHash({tab,taskView,meetingView,projectId,meetingId}){
 const section=['tasks','progress'].includes(tab)?tab:null;
 const query=new URLSearchParams({tab:section?'team':tab});
 if(section)query.set('section',section);
 if(tab==='tasks'&&['mine','board'].includes(taskView))query.set('view',taskView);
 if(tab==='team'){
  if(meetingView&&meetingView!=='upcoming')query.set('view',meetingView);
  if(projectId&&meetingId){
   query.set('project',projectId);
   query.set('meeting',meetingId);
  }
 }
 return '#'+query.toString();
}
