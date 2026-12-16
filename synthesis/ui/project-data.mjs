export async function loadProjectData(client){
 const me=await client.me();if(!me?.project_id)return null;
 const [project,bundle,meetings]=await Promise.all([client.project(me.project_id),client.tasks(me.project_id),client.meetings(me.project_id)]);
 if(project.id!==me.project_id||!Array.isArray(bundle.tasks)||!Array.isArray(bundle.roles)||!Array.isArray(meetings))throw new Error('Invalid project response');
 return {project,tasks:bundle.tasks,roles:bundle.roles,progress:bundle.progress,meetings};
}
export function projectMetrics(data){return {members:data.project.members.length,tasks:data.tasks.length,progress:data.progress,meetings:data.meetings.filter(m=>m.status==='confirmed').length};}
