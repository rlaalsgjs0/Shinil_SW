import {DatabaseSync} from 'node:sqlite';
import {projectOverview} from './overview.mjs';
import {applyProjectEvent} from './events.mjs';
export function openProjectStore(path){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS synthesis_projects(id TEXT PRIMARY KEY, snapshot TEXT NOT NULL); CREATE TABLE IF NOT EXISTS synthesis_outbox(project_id TEXT NOT NULL REFERENCES synthesis_projects(id), id TEXT NOT NULL, payload TEXT NOT NULL, delivered INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(project_id,id));');
 const read=db.prepare('SELECT snapshot FROM synthesis_projects WHERE id=?');
 const get=id=>{const row=read.get(id);return row?JSON.parse(row.snapshot):null;};
 return {
 create(id,project){if(typeof id!=='string'||!id)throw new Error('Invalid project id');const snapshot={...project,revision:0,processedEvents:[]};projectOverview(snapshot);db.prepare('INSERT INTO synthesis_projects VALUES (?,?)').run(id,JSON.stringify(snapshot));return snapshot;},
 get,
 apply(id,event,options){db.exec('BEGIN IMMEDIATE');try{const project=get(id);if(!project)throw new Error('Unknown project');const result=applyProjectEvent(project,event,options);db.prepare('UPDATE synthesis_projects SET snapshot=? WHERE id=?').run(JSON.stringify(result.project),id);const insert=db.prepare('INSERT INTO synthesis_outbox(project_id,id,payload) VALUES (?,?,?)');for(const e of result.events)insert.run(id,e.id,JSON.stringify(e));db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}},
 pending(id){return db.prepare('SELECT payload FROM synthesis_outbox WHERE project_id=? AND delivered=0 ORDER BY rowid').all(id).map(r=>JSON.parse(r.payload));},
 acknowledge(id,eventId){return db.prepare('UPDATE synthesis_outbox SET delivered=1 WHERE project_id=? AND id=?').run(id,eventId).changes;},
 close(){db.close();}
 };
}
