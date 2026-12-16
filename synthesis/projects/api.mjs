import {projectOverview} from './overview.mjs';
export function createProjectApi(store,authorize){
 if(typeof authorize!=='function')throw new TypeError('Authorization required');
 return async function dispatch({actor,method,projectId,action,body}){
 if(!actor||!await authorize(actor,projectId,method,action))return {status:403,body:{error:'Forbidden'}};
 if(method==='GET'&&action==='overview'){const p=store.get(projectId);return p?{status:200,body:projectOverview(p)}:{status:404,body:{error:'Not found'}};}
 if(method==='POST'&&action==='events'){
 try{return {status:200,body:store.apply(projectId,body)};}catch(e){if(e.message==='Revision conflict')return {status:409,body:{error:'Revision conflict'}};if(e.message==='Unknown project')return {status:404,body:{error:'Not found'}};if(['Invalid event','Unknown event type','Invalid transition','Blocked task','Active dependent task'].includes(e.message))return {status:400,body:{error:e.message}};throw e;}
 }
 return {status:405,body:{error:'Unsupported operation'}};
 };
}
