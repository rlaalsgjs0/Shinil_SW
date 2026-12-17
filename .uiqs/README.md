# TeamTime UIQS 평가

기준은 [UIQS v1.0의 고정 커밋](https://github.com/rlaalsgjs0/UIQS/tree/aa45677cbc20e7179d6366ead39a7be2fdc3efa3)입니다. `upstream-revision`을 바꾸기 전까지 `check.sh`는 해당 커밋의 원본 평가 엔진을 사용합니다. 초기 평가 기준 코드는 작업공간 재설계 브랜치의 `72b5f99047b2ef130613459476c8c12b8c9bca4f`입니다.

UIQS는 항목별 다섯 점수를 합산한 뒤 가중 총점을 계산합니다. 항목별 최소점, 총점 92점, 차단 결함 0건, 검증 완료 및 사람 승인이 모두 필요합니다. 측정 스크립트는 화면 증거를 만들고, 원본 엔진은 기록된 점수와 증거를 검증합니다. 이번 평가는 Chromium에서 확인한 범위를 기록했습니다. Firefox·WebKit, 실기기, 스크린리더, 장문·대량 데이터와 모든 오류·권한 조합은 추가 확인이 필요합니다.

## 재현

프로젝트 루트에서 Node 24와 기존 Playwright 테스트 환경을 사용합니다. 기준 코드와 개선 코드에서 같은 프로필, 브라우저, 뷰포트로 측정합니다.

```sh
python -m pip install -r test/browser/requirements.txt
python -m playwright install chromium
python .uiqs/measure.py /tmp/teamtime-uiqs-current
sh .uiqs/check.sh evaluate
sh .uiqs/check.sh check
```

스크립트는 메모리 DB와 시연 데이터를 사용합니다. 기존 Chromium을 지정하려면 `CHROMIUM_PATH`를 설정합니다. 평가 증거를 추가할 때 해당 기준의 최저 관측 점수와 근거를 기록합니다. 미검증 기준은 `null`로 둡니다. 사람의 승인과 검증 완료 플래그는 담당자가 근거를 직접 확인한 뒤 업데이트합니다.

## 스킬 적용

탐색과 레이아웃은 `better-layout`, 컨트롤과 표면은 `better-ui`, 한글 글꼴과 행간은 `better-typography`, 키보드와 상태 공지는 `better-accessibility`를 적용합니다. 종합 검토는 `better-interface`로 수행하고, 결과를 UIQS 기준 ID와 연결합니다. 평가 기준과 채점 척도는 UIQS 원본을 따릅니다.

아래 엔진 결과는 최초 평가 당시 엔진 `b7ce940`으로 생성한 기록입니다. 현재 고정 엔진으로 재현하려면 위 실행 명령을 사용합니다.

- [초기 평가](initial.json) · [초기 엔진 결과](evidence/initial-result.json)
- [개선 후 평가](evaluation.json) · [개선 후 엔진 결과](evidence/final-result.json)
- [항목별 결과와 남은 검증](report.md)
- [브라우저 스크린샷 전후 비교](evidence/comparison.pdf)

## 후보 버전 호환성 검증

정식 고정 버전을 변경하지 않고 UIQS 개발 커밋을 검증할 수 있습니다.

```sh
UIQS_REVISION=aa45677cbc20e7179d6366ead39a7be2fdc3efa3 sh .uiqs/check.sh evaluate
```

위 SHA는 초기 및 현재 평가 데이터와의 호환성을 확인한 UIQS main 병합 커밋입니다. 이 명령은 기존 평가 JSON의 엔진 호환성을 확인합니다. 브라우저 평가는 별도 측정 명령으로 실행합니다.

초기 및 현재 평가 입력을 모두 후보 엔진으로 검증하려면 다음 명령을 사용합니다.

```sh
UIQS_REVISION=aa45677cbc20e7179d6366ead39a7be2fdc3efa3 sh .uiqs/check-candidate.sh
```

이 스크립트는 호환성 확인용이며 품질 게이트 통과나 사람 승인을 의미하지 않습니다. UIQS 저장소에 접근 가능한 Git 인증 및 Python 의존성이 필요합니다.

## 구버전 기능 확장 후속 측정
프로필에 320px를 추가하고 검색, 알림 기록, 알림 설정, 회의 협업, 분석 화면을 별도로 수집한다. 확장된 모달에서는 표시되는 조작부의 높이(40px 미만 실패), 가로 넘침, 배경 비활성화, 모달 내부 포커스를 확인한다. 기존 초기/최종 평가 JSON과 PDF는 당시 8개 너비의 역사적 기록이다. 새 실행 증거는 Actions 산출물에 저장되며 그 결과만으로 공식 품질 점수나 사람 승인을 확정하지 않는다.
