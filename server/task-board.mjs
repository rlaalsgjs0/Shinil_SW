export function taskBoard(tasks){
 const columns={unassigned:[],todo:[],doing:[],review:[],blocked:[],done:[]};
 for(const task of tasks){
  if(task.status===null)continue;
  const status=task.status==='done'?'done':task.blocked_by?.length?'blocked':task.status;
  if(!Object.hasOwn(columns,status))continue;
  columns[status].push(task.id);
 }
 return columns;
}
