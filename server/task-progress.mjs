export const roleDone=role=>Boolean(role.member_id)&&role.status==='done';

export function taskStatus(roles,readiness) {
  if (readiness?.blocked_by.length) return 'blocked';
  if (!roles.length||roles.some(r=>!r.member_id)) return 'unassigned';
  if (roles.every(roleDone)) return 'done';
  if (roles.some(r=>r.status==='blocked' && r.status!=='done')) return 'blocked';
  if (roles.filter(r=>r.status!=='done').every(r=>r.status==='review')) return 'review';
  if (roles.some(r=>r.status!=='todo')) return 'doing';
  return 'todo';
}
export function roleProgress(roles,readiness){
  return !roles.length||readiness?.blocked_by.length?0:roles.filter(roleDone).length/roles.length;
}
export function progress(tasks, roles, rootId = null, readiness) {
  const children = id => tasks.filter(t=>t.parent_id===id);
  const leaves = id => { const own=children(id); return own.flatMap(t => children(t.id).length ? leaves(t.id) : [t]); };
  const list = leaves(rootId);
  if (!list.length) return null;
  return list.reduce((n,t)=>n+roleProgress(roles.filter(r=>r.task_id===t.id),readiness?.get(t.id)),0)/list.length;
}
