import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTaskFeature} from '../public/features/tasks.js';
import {renderNoticeItem} from '../public/features/notices.js';
import {readFileSync} from 'node:fs';

test('leaf task names have no blank disclosure placeholder; parents preserve disclosure semantics',()=>{
 const task=(id,title,parent_id=null)=>({id,title,parent_id,status:'todo',priority:'normal',progress:null});
 const state={taskView:'all',me:{role:'member'},collapsed:new Set(),tasks:{tasks:[task('p','Parent'),task('c','Child','p'),task('l','Leaf')],roles:[]}};
 const feature=createTaskFeature(state,{mine:()=> 'm',member:()=> ''});
 const html=feature.tasksView();
 assert.doesNotMatch(html,/task-leaf/);
 assert.equal((html.match(/data-action="toggle-task"/g)||[]).length,1);
 assert.match(html,/aria-expanded="true" aria-controls="task-children-p"/);
 assert.match(html,/<span class="task-name">\s*<button[^>]+class="link task-title"[^>]*>Leaf<\/button>/);
 state.collapsed.add('p');
 assert.match(feature.tasksView(),/aria-expanded="false" aria-controls="task-children-p"/);
 assert.doesNotMatch(feature.tasksView(),/data-id="c" aria-haspopup="dialog">Child/);
});
test('notification content is structured and escaped, with read action only for unread items',()=>{
 const notice={id:'one',type:'other',body:'<script>bad</script>',created_at:'2026-12-17T00:00:00Z',read_at:null};
 const html=renderNoticeItem(notice);
 assert.match(html,/class="notice-details"/);
 assert.match(html,/class="notice-message">&lt;script&gt;bad&lt;\/script&gt;/);
 assert.match(html,/class="muted notice-date"/);
 assert.match(html,/data-action="read-notice"/);
 assert.doesNotMatch(renderNoticeItem({...notice,read_at:notice.created_at}),/data-action="read-notice"/);
});
test('notification list and dialogs use shared spacing tokens',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.ok(css.includes('.notice-list{display:grid;gap:var(--gap-content)'));
 assert.ok(css.includes('#notice-results{display:grid;gap:var(--gap-content)'));
 assert.ok(css.includes('.notice-details{display:grid;gap:var(--gap-label)'));
});
