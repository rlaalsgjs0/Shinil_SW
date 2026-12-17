import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { addDays } from '../public/shared/availability.js';

const [address, mode, ...extra] = process.argv.slice(2);
const writeTest = mode === '--write-test';

function deploymentUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('검사할 배포 URL을 설정하세요.');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('배포 URL은 HTTPS 원본 주소로 지정하세요. 로컬 확인은 루프백 HTTP 주소를 사용할 수 있습니다.');
  }
  return url;
}

async function request(base, step, path, { status = 200, method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  let response;
  try {
    response = await fetch(new URL(path, base), {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error(`${step} 실패: 연결, TLS, 리디렉션 또는 응답 시간 초과를 확인하세요.`);
  }
  if (response.status !== status) {
    await response.body?.cancel();
    throw new Error(`${step} 실패: HTTP ${response.status}, 예상 상태 ${status}`);
  }
  return response;
}

async function readJson(response, step) {
  try {
    return await response.json();
  } catch {
    throw new Error(`${step} 실패: JSON 응답을 읽을 수 없습니다.`);
  }
}

function sessionCookie(response, base, step) {
  const header = response.headers.getSetCookie().find(value => value.startsWith('tt_session='));
  if (!header || header.startsWith('tt_session=;')) {
    throw new Error(`${step} 실패: 세션 쿠키가 없습니다.`);
  }
  if (base.protocol === 'https:' && !/;\s*Secure\s*(?:;|$)/i.test(header)) {
    throw new Error(`${step} 실패: HTTPS 세션 쿠키에 Secure 속성이 없습니다.`);
  }
  return header.split(';', 1)[0];
}

async function checkReadOnly(base) {
  const status = await readJson(await request(base, '상태 확인', '/healthz'), '상태 확인');
  if (status?.ok !== true) throw new Error('상태 확인 실패: DB 준비 응답을 확인하세요.');
  const home = await request(base, '첫 화면 확인', '/');
  if (!/^text\/html\b/i.test(home.headers.get('content-type') ?? '') ||
      !/<script\b[^>]*\bsrc=["']\/app\.js["']/i.test(await home.text())) {
    throw new Error('첫 화면 확인 실패: 팀타임 HTML을 찾을 수 없습니다.');
  }
}

async function checkWriteFlow(base) {
  const name = `배포 검사 ${randomUUID().slice(0, 8)}`;
  const policy=await readJson(await request(base,'팀 생성 정책','/api/service'),'팀 생성 정책');
  const betaCode=process.env.TEAMTIME_STAGING_BETA_CODE;
  if(policy.creation==='closed'||(policy.creation==='beta'&&!betaCode)){
    throw new Error('스테이징 팀 생성을 허용하고 TEAMTIME_STAGING_BETA_CODE를 설정하세요.');
  }
  const created = await request(base, '프로젝트 생성', '/api/projects', {
    status: 201, method: 'POST', body: { name, nickname: '검사 방장', requestId: randomUUID(), beta_code:betaCode },
  });
  const ownerCookie=sessionCookie(created, base, '프로젝트 생성');
  const project = await readJson(created, '프로젝트 생성');
  if (!project?.projectId || !project?.inviteCode) throw new Error('프로젝트 생성 실패: 참여에 필요한 정보가 없습니다.');
  const projectPath = `/api/projects/${encodeURIComponent(project.projectId)}`;
  console.log(`테스트 프로젝트 생성 완료: ${name}`);

  const joined = await request(base, '초대 참여', '/api/join', {
    status: 201, method: 'POST', body: { code: project.inviteCode, nickname: '검사 조원', requestId: randomUUID() },
  });
  const cookie = sessionCookie(joined, base, '초대 참여');
  const participant = await readJson(await request(base, '조원 세션 확인', '/api/me', { cookie }), '조원 세션 확인');
  if (participant?.project_id !== project.projectId || participant?.role !== 'member') {
    throw new Error('조원 세션 확인 실패: 참여한 프로젝트 또는 권한이 다릅니다.');
  }

  const date=addDays(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'}),1);
  const path = projectPath + '/schedules';
  const saved = await request(base, '일정 저장', path, {
    status: 201, method: 'POST', cookie, body: {
      kind: 'date', date, start_min: 540, end_min: 600, status: 'unavailable', requestId: randomUUID(),
    },
  });
  const { id } = await readJson(saved, '일정 저장');
  const query = new URLSearchParams({ start_date: date, end_date: date });
  const result = await readJson(await request(base, '일정 재조회', `${path}?${query}`, { cookie }), '일정 재조회');
  if (!id || !result?.schedules?.some(schedule => schedule.id === id && schedule.member_id === participant.id &&
      schedule.date === date && schedule.start_min === 540 && schedule.end_min === 600 && schedule.status === 'unavailable')) {
    throw new Error('일정 재조회 실패: 저장한 조원 일정이 응답에 없습니다.');
  }
  console.log('초대 참여, 일정 저장 및 재조회 통과');

  const owner=await readJson(await request(base,'방장 확인','/api/me',{cookie:ownerCookie}),'방장 확인');
  const period={start_date:date,end_date:date};
  await (await request(base,'시간 제출 요청',projectPath+'/availability/remind',{
    method:'POST',body:period,cookie:ownerCookie,
  })).body?.cancel();
  for(const session of [ownerCookie,cookie]){
    await (await request(base,'가능 시간 제출',projectPath+'/confirmations',{
      status:201,method:'POST',body:period,cookie:session,
    })).body?.cancel();
  }
  const selected=[owner.id,participant.id];
  const options={selected,startDate:date,endDate:date,duration:60,from:540,to:660,weekends:true};
  const recommendations=await readJson(await request(base,'회의 추천',projectPath+'/recommend',{
    method:'POST',body:options,cookie:ownerCookie,
  }),'회의 추천');
  const candidate=recommendations.items?.find(item=>item.start==='10:00'&&item.attending.length===2);
  if(!candidate)throw new Error('회의 추천 실패: 두 사람이 가능한 후보가 없습니다.');
  const meeting=await readJson(await request(base,'회의 확정',projectPath+'/meetings',{
    status:201,method:'POST',cookie:ownerCookie,body:{
      ...options,date,start:candidate.start,end:candidate.end,attendees:selected,title:name,requestId:randomUUID(),
    },
  }),'회의 확정');
  if(!meeting.id)throw new Error('회의 확정 실패: 회의 ID가 없습니다.');
  const file=await request(base,'캘린더 다운로드',`${projectPath}/meetings/${encodeURIComponent(meeting.id)}/calendar.ics`,{cookie});
  if(!/^text\/calendar\b/i.test(file.headers.get('content-type')??'')||
    !((await file.text()).includes(`SUMMARY:${name}`))){
    throw new Error('캘린더 다운로드 실패: 확정한 회의가 파일에 없습니다.');
  }
  console.log('시간 제출 요청, 조원 제출, 회의 추천·확정, 캘린더 다운로드 통과');

  const task=await readJson(await request(base,'과제 등록',projectPath+'/tasks',{
    status:201,method:'POST',cookie:ownerCookie,body:{title:name,estimate:2,requestId:randomUUID()},
  }),'과제 등록');
  const role=await readJson(await request(base,'역할 배정',projectPath+'/roles',{
    status:201,method:'POST',cookie:ownerCookie,body:{task_id:task.id,member_id:participant.id,description:'검사 역할',estimate:1},
  }),'역할 배정');
  await (await request(base,'조원 역할 완료',projectPath+'/roles/'+encodeURIComponent(role.id),{
    method:'PATCH',cookie,body:{version:1,status:'done'},
  })).body?.cancel();
  const tasks=await readJson(await request(base,'과제 진행률 재조회',projectPath+'/tasks',{cookie:ownerCookie}),'과제 진행률 재조회');
  if(!tasks.tasks?.some(item=>item.id===task.id&&item.progress===1)||
     !tasks.roles?.some(item=>item.id===role.id&&item.status==='done')){
    throw new Error('과제 진행률 재조회 실패: 완료 역할이 반영되지 않았습니다.');
  }
  await (await request(base,'조원 로그아웃','/api/logout',{method:'POST',cookie,body:{}})).body?.cancel();
  await (await request(base,'로그아웃 후 접근 거부',projectPath+'/tasks',{status:401,cookie})).body?.cancel();
  console.log('과제 등록, 담당 역할 완료, 진행률 확인, 로그아웃 후 권한 검증 통과');

}

try {
  if ((mode && !writeTest) || extra.length) throw new Error('사용법: node scripts/check-deployment.mjs <배포 URL> [--write-test]');
  const base = deploymentUrl(address);
  if (writeTest && process.env.TEAMTIME_PUBLIC_URL &&
      deploymentUrl(process.env.TEAMTIME_PUBLIC_URL).origin === base.origin) {
    throw new Error('쓰기 검사는 운영 주소와 다른 스테이징 주소를 사용해야 합니다.');
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await checkReadOnly(base);
      break;
    } catch (error) {
      if (attempt === 3) throw error;
      console.error(`읽기 검사 ${attempt}/3: ${error.message}`);
      await delay(5000);
    }
  }
  console.log('상태 및 첫 화면 검사 통과');
  if (writeTest) await checkWriteFlow(base);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
