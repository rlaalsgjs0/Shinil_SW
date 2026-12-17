// Additive summary; existing task status and progress semantics are unchanged.
export function taskInsights(tasks,today){
 const leaves=tasks.filter(t=>t.status!==null);
 const open=leaves.filter(t=>t.status!=='done');
 const soon=new Date(today+'T12:00:00Z');soon.setUTCDate(soon.getUTCDate()+3);
 const limit=soon.toISOString().slice(0,10);
 return {total:leaves.length,completed:leaves.length-open.length,overdue:open.filter(t=>t.due_date&&t.due_date<today).map(t=>t.id),dueSoon:open.filter(t=>t.due_date&&t.due_date>=today&&t.due_date<=limit).map(t=>t.id),waiting:open.filter(t=>t.blocked_by?.length).map(t=>t.id),unassigned:open.filter(t=>t.status==='unassigned').map(t=>t.id)};
}
