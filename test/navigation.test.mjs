import test from 'node:test';
import assert from 'node:assert/strict';
import { viewFromHash, viewHash } from '../public/navigation.js';

test('과제 보기와 회의 링크를 새로 열어도 같은 화면을 복원한다', () => {
  for (const route of [
    {tab:'tasks',taskView:'mine'},
    {tab:'tasks',taskView:'all'},
    {tab:'team',meetingView:'past',projectId:'project-1',meetingId:'meeting-2'},
    {tab:'team',meetingView:'cancelled'},
    {tab:'mine'},
  ]) assert.deepEqual(viewFromHash(viewHash(route)),route);
});

test('초대 링크, 잘못된 화면 및 유효하지 않은 회의 식별자를 처리한다', () => {
  assert.equal(viewFromHash('#invite=sample&tab=team'),null);
  assert.equal(viewFromHash('#tab=invalid'),null);
  assert.deepEqual(viewFromHash('#tab=team&view=invalid&project=id&meeting=%2F'),{tab:'team',meetingView:'upcoming'});
  assert.deepEqual(viewFromHash('#tab=team&meeting=meeting-2'),{tab:'team',meetingView:'upcoming'});
});
