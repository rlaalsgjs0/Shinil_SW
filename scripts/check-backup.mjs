import { readdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const directory=process.env.TEAMTIME_BACKUP_DIR;
const maxAgeHours=Number(process.env.TEAMTIME_BACKUP_MAX_AGE_HOURS??26);
const filename=/^teamtime-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z\.sqlite$/;

try{
  if(!directory||!Number.isFinite(maxAgeHours)||maxAgeHours<=0){
    throw new Error('Set the backup directory and a positive maximum age.');
  }
  const candidates=(await readdir(directory)).filter(name=>filename.test(name)).sort().reverse();
  const latest=candidates[0];
  if(!latest)throw new Error('No completed Teamtime backup was found.');
  const [,day,hour,minute,second]=latest.match(filename);
  const timestamp=Date.parse(`${day}T${hour}:${minute}:${second}Z`);
  const age=Date.now()-timestamp;
  const stat=await lstat(join(directory,latest));
  if(!Number.isFinite(timestamp)||age< -300_000||!stat.isFile()||stat.size===0){
    throw new Error('The newest Teamtime backup is invalid or incomplete.');
  }
  if(age>maxAgeHours*3_600_000){
    throw new Error(`The newest Teamtime backup is older than ${maxAgeHours} hours.`);
  }
  console.log(`Last completed backup: ${new Date(timestamp).toISOString()} (${stat.size} bytes)`);
}catch(error){
  console.error(error.message);
  const alert=process.env.TEAMTIME_BACKUP_ALERT_COMMAND;
  if(alert){
    const result=spawnSync(alert,[error.message],{stdio:'inherit',timeout:10_000});
    if(result.status!==0)console.error('Teamtime backup alert command failed.');
  }
  process.exitCode=1;
}
