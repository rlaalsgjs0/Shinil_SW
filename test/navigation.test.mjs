import test from 'node:test';
import assert from 'node:assert/strict';
import { viewFromHash, viewHash } from '../public/navigation.js';

test('과제 보기와 회의 링크를 새로 열어도 같은 화면을 복원한다', () => {
  for (const route of [
    {tab:'tasks',taskView:'mine'},
    {tab:'tasks',taskView:'board'},
    {tab:'tasks',taskView:'all'},
    {tab:'progress'},
    {tab:'team',meetingView:'past',projectId:'project-1',meetingId:'meeting-2'},
    {tab:'team',meetingView:'cancelled'},
    {tab:'mine'},
    {tab:'team-overview'},
    {tab:'team',meetingView:'upcoming'},
  ]) assert.deepEqual(viewFromHash(viewHash(route)),route);
});

test('초대 링크, 잘못된 화면 및 유효하지 않은 회의 식별자를 처리한다', () => {
  assert.equal(viewFromHash('#invite=sample&tab=team'),null);
  assert.equal(viewFromHash('#tab=invalid'),null);
  assert.deepEqual(viewFromHash('#tab=team&view=invalid&project=id&meeting=%2F'),{tab:'team',meetingView:'upcoming'});
  assert.deepEqual(viewFromHash('#tab=team&meeting=meeting-2'),{tab:'team',meetingView:'upcoming'});
});

test('팀 일정의 하위 보기 주소와 이전 과제·진행 현황 링크를 복원한다', () => {
  assert.equal(viewHash({tab:'tasks',taskView:'mine'}),'#tab=team&section=tasks&view=mine');
  assert.equal(viewHash({tab:'progress'}),'#tab=team&section=progress');
  assert.equal(viewHash({tab:'team-overview'}),'#tab=team');
  assert.equal(viewHash({tab:'team',meetingView:'upcoming'}),'#tab=team&section=schedule');
  assert.deepEqual(viewFromHash('#tab=tasks&view=mine'),{tab:'tasks',taskView:'mine'});
  assert.deepEqual(viewFromHash('#tab=progress'),{tab:'progress'});
  assert.deepEqual(viewFromHash('#tab=team&section=unknown'),{tab:'team-overview'});
  assert.deepEqual(viewFromHash('#tab=team&section=tasks&project=project-1&meeting=meeting-2'),{
    tab:'team',meetingView:'upcoming',projectId:'project-1',meetingId:'meeting-2',
  });
});
