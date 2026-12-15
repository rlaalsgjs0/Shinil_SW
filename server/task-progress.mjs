export function taskStatus(roles) {
  if (!roles.length||roles.every(r=>!r.member_id)) return 'unassigned';
  if (roles.every(r=>r.status==='done')) return 'done';
  if (roles.some(r=>r.status==='blocked' && r.status!=='done')) return 'blocked';
  if (roles.filter(r=>r.status!=='done').every(r=>r.status==='review')) return 'review';
  if (roles.some(r=>r.status!=='todo')) return 'doing';
  return 'todo';
}
export function progress(tasks, roles, rootId = null) {
  const children = id => tasks.filter(t=>t.parent_id===id);
  const leaves = id => { const own=children(id); return own.flatMap(t => children(t.id).length ? leaves(t.id) : [t]); };
  const list = leaves(rootId);
  if (!list.length) return null;
  return list.reduce((n,t)=>{const rs=roles.filter(r=>r.task_id===t.id);return n+(rs.length?rs.filter(r=>r.status==='done').length/rs.length:0);},0)/list.length;
}
