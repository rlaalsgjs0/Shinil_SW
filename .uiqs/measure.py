"""Capture reproducible TeamTime browser evidence without mutating production data."""
import argparse
import json
import os
from pathlib import Path
import subprocess

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PROFILE = json.loads((ROOT / ".uiqs/profile.json").read_text())
PAGES = {
    "dashboard": "대시보드", "mine": "내 일정", "team-overview": "팀 일정 대시보드",
    "team": "팀 시간표·회의", "tasks": "과제·역할", "progress": "진행 현황", "settings": "설정",
}
EXTRA_STATES = {"loading", "entry", "copy", "meeting-dialog", "recommend-error", "roles", "empty",
                "project-analysis", "project-search", "notice-history", "notice-settings", "meeting-collaboration", "appearance-dialog", "appearance-dark"}
ENHANCED_MODAL_STATES = {"project-search", "notice-history", "notice-settings", "meeting-collaboration", "appearance-dialog"}
START = """
import {createApp} from './server.mjs'; import {openDb} from './db.mjs';
const app=createApp(openDb(':memory:'),{requireBetaCode:true,betaCode:'local-uiqs'});
app.listen(0,'127.0.0.1',()=>console.log(app.address().port));
"""
GEOMETRY = """() => {
 const box = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  return {height:r.height,top:r.top,bottom:r.bottom,padding:s.padding, gap:s.gap,
    lineHeight:s.lineHeight, color:s.color, background:s.backgroundColor,
    border:s.borderTopWidth, font:s.fontFamily}; };
 const inputs = [...document.querySelectorAll('#copy-week-form input,#copy-week-form button,#exception-form input,#exception-form button')];
 return { viewport:innerWidth, document:document.documentElement.scrollWidth,
   font:[...document.fonts].some(f=>f.family.includes('Pretendard')&&f.status==='loaded'),
   pairs:inputs.map(box), heading:document.querySelector('h1')?.textContent,
   nav:[...document.querySelectorAll('nav [aria-current=page]')].filter(el=>el.getClientRects().length).length,
   focus:document.activeElement?.id,
   calendarControls:[...document.querySelectorAll('.calendar-controls button,.calendar-controls input')].filter(el=>el.getClientRects().length).map(box),
   loadingRole:document.querySelector('.loading')?.getAttribute('role') ?? null,
   close:document.querySelector('.modal [data-action=close-modal]') ? box(document.querySelector('.modal [data-action=close-modal]')) : null,
   formTargets:[...document.querySelectorAll("form button:is([type=submit],:not([type])):not(.calendar-hour,.calendar-event,.heat,.slot)")].filter(el=>el.getClientRects().length).map(box),
   dates:[...document.querySelectorAll('input[type=date]')].filter(el=>el.getClientRects().length).map(el=>el.labels.length),
   enhancedControls:[...document.querySelectorAll(".modal :is(button,summary,select,input[type=search],input:not([type]),textarea)")]
      .filter(el=>el.getClientRects().length&&!el.matches(':disabled')&&(!el.closest('details:not([open])')||el.matches('details:not([open]) > summary'))).map(box),
   dialogContained:document.querySelector(".modal")?document.querySelector(".modal").scrollWidth<=document.querySelector(".modal").clientWidth+1:null,
   dialogFocus:document.querySelector(".modal")?document.querySelector(".modal").contains(document.activeElement):null,
   backgroundInert:document.querySelector(".modal")?[".app-shell",".bottom-nav","#demo-banner"].every(sel=>document.querySelector(sel)?.inert)&&document.querySelector("#skip-to-content")?.hidden===true:null,
   panel:document.querySelector('main .card') ? box(document.querySelector('main .card')) : null };
}"""


def measure(browser, base, out):
    observations = {}
    for width in PROFILE["widths"]:
        with browser.new_context(viewport={"width": width, "height": 900}, locale=PROFILE["locale"],
                                 timezone_id=PROFILE["timezone"], reduced_motion="reduce") as context:
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            cases = {}

            def capture(name):
                page.evaluate("document.fonts.ready.then(() => true)")
                cases[name] = page.evaluate(GEOMETRY)
                page.screenshot(path=out / f"{width}-{name}.jpg", type="jpeg", quality=61)

            pending = []
            page.route("**/api/service", lambda route: pending.append(route))
            with page.expect_request("**/api/service"):
                page.goto(base, wait_until="domcontentloaded")
            expect(page.get_by_text("팀타임을 불러오는 중…", exact=True)).to_be_visible()
            page.wait_for_function("document.readyState !== 'loading'")
            capture("loading")
            pending[0].fulfill(json={"creation": "closed"})
            expect(page.get_by_role("link", name="시연 모드 시작")).to_be_visible()
            capture("entry")
            page.unroute("**/api/service")

            page.goto(base + "/demo")
            expect(page.locator("#page-title")).to_have_text("대시보드")
            for deadline, label in [("soon", "마감 임박 과제 보기"), ("late", "기한 초과 과제 보기")]:
                page.get_by_role("button", name=label).click()
                expect(page.locator("#page-title")).to_have_text("진행 현황")
                expect(page.locator("[data-team-section=progress]")).to_have_attribute("aria-pressed","true")
                expect(page.locator("#filter-deadline")).to_have_value(deadline)
                page.get_by_role("button", name="필터 초기화").click() if page.get_by_role("button", name="필터 초기화").count() else page.get_by_role("button", name="전체 보기", exact=True).click()
                page.locator("[data-tab=dashboard]:visible").first.click()
                expect(page.locator("#page-title")).to_have_text("대시보드")
            for tab, title in PAGES.items():
                if tab in ("team", "tasks", "progress"):
                    page.locator(f"[data-team-section={tab}]").click()
                    expect(page.locator(f"[data-team-section={tab}]")).to_have_attribute("aria-pressed","true")
                else:
                    page.locator(f"[data-tab={tab}]:visible").first.click()
                expect(page.locator("#page-title")).to_have_text(title)
                expect(page).to_have_title(f"{title} · 팀타임")
                page.wait_for_load_state("networkidle")
                capture(tab)
                if tab == "settings":
                    field = page.locator("#project-form input[name=name]")
                    if field.count():
                        original = field.input_value()
                        field.fill("")
                        page.locator("#project-form button").click()
                        expect(field).to_have_attribute("aria-invalid", "true")
                        field.fill(original)
                        expect(field).not_to_have_attribute("aria-invalid", "true")
                if tab == "mine":
                    page.locator("#copy-week-form").scroll_into_view_if_needed()
                    capture("copy")
                if tab == "team":
                    page.get_by_role("button", name="추천 찾기").click()
                    page.get_by_role("button", name="이 시간으로 회의 확정").first.click()
                    expect(page.get_by_role("dialog")).to_be_visible()
                    capture("meeting-dialog")
                    page.keyboard.press("Escape")
                    expect(page.get_by_role("button", name="이 시간으로 회의 확정").first).to_be_focused()
                    fail = lambda route: route.fulfill(status=500, json={"error": "서버 오류가 발생했습니다."})
                    page.route("**/recommend", fail)
                    page.get_by_role("button", name="추천 찾기").click()
                    expect(page.locator("#recommend-error")).to_be_visible()
                    expect(page.locator("#recommend-error")).to_have_attribute("role", "alert")
                    expect(page.locator("#recommend-error")).to_be_focused()
                    capture("recommend-error")
                    page.unroute("**/recommend", fail)
                    page.locator(".meeting-item [data-action=meeting-record]").first.click()
                    expect(page.locator("#meeting-agenda-section")).to_be_visible()
                    capture("meeting-collaboration")
                    page.keyboard.press("Escape")
                    expect(page.get_by_role("dialog")).to_have_count(0)
                if tab == "tasks":
                    page.get_by_role("button", name="내 할 일", exact=True).click()
                    capture("roles")
                if tab == "progress":
                    page.get_by_label("제목 검색").fill("UIQS — 결과 없음")
                    expect(page.get_by_role("button", name="필터 초기화")).to_be_visible()
                    capture("empty")
                    page.get_by_role("button", name="필터 초기화").click()
                    expect(page.get_by_label("제목 검색")).to_be_focused()
                    page.get_by_role("button", name="프로젝트 분석 보기").click()
                    expect(page.locator("#project-analysis")).to_be_focused()
                    capture("project-analysis")
                if tab == "dashboard":
                    page.get_by_role("button",name="검색",exact=True).click()
                    page.locator("#project-search").fill("프로토타입")
                    expect(page.locator("#project-search-results")).to_have_attribute("aria-busy","false")
                    capture("project-search")
                    page.keyboard.press("Escape")
                    expect(page.get_by_role("button",name="검색",exact=True)).to_be_focused()
                    page.locator("button.notice-trigger[data-action=open-notices]").click()
                    expect(page.locator("#notice-results")).to_have_attribute("aria-busy","false")
                    expect(page.locator("#notice-results").get_by_text("검색 결과",exact=False)).to_be_visible()
                    capture("notice-history")
                    page.get_by_role("button",name="알림 설정",exact=True).click()
                    expect(page.locator("#notice-settings-form")).to_be_visible()
                    capture("notice-settings")
                    page.keyboard.press("Escape")
                    expect(page.locator("button.notice-trigger[data-action=open-notices]")).to_be_focused()
                    expect(page.locator(".version-switch")).to_have_count(0)
                    theme_trigger = page.get_by_role("button", name="테마 설정", exact=True)
                    theme_trigger.click()
                    expect(page.get_by_role("dialog", name="테마 설정")).to_be_visible()
                    expect(page.locator(".theme-option")).to_have_count(4)
                    capture("appearance-dialog")
                    page.locator('[data-theme-id="dark"]').click()
                    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
                    page.keyboard.press("Escape")
                    expect(theme_trigger).to_be_focused()
                    capture("appearance-dark")
                    theme_trigger.click()
                    page.locator('[data-theme-id="purple"]').click()
                    expect(page.locator("html")).to_have_attribute("data-theme", "purple")
                    page.keyboard.press("Escape")
                    expect(theme_trigger).to_be_focused()


            observations[str(width)] = {"cases": cases, "page_errors": errors}
            print(width, len(cases), "states", flush=True)
    return observations


def evidence_errors(observations):
    """Report execution failures without converting evidence into UIQS scores."""
    failures = []
    for width in PROFILE["widths"]:
        row = observations.get(str(width))
        if row is None:
            failures.append(f"{width}: missing viewport")
            continue
        for error in row["page_errors"]:
            failures.append(f"{width}: page error: {error}")
        expected = set(PAGES) | EXTRA_STATES
        for name in sorted(expected - row["cases"].keys()):
            failures.append(f"{width}: missing state {name}")
        for name, case in row["cases"].items():
            if case["document"] > case["viewport"] + 1:
                failures.append(f"{width}/{name}: document horizontal overflow")
            if name in ENHANCED_MODAL_STATES:
                if not case.get("dialogContained"):
                    failures.append(f"{width}/{name}: modal horizontal overflow")
                if not case.get("dialogFocus") or not case.get("backgroundInert"):
                    failures.append(f"{width}/{name}: modal focus or inert failure")
                if not case.get("enhancedControls") or any(c["height"] < 40 for c in case["enhancedControls"]):
                    failures.append(f"{width}/{name}: interactive target below 40px")
    return failures


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--browser", choices=PROFILE["browsers"], default="chromium")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with subprocess.Popen(["node", "--input-type=module", "-e", START], cwd=ROOT,
                          stdout=subprocess.PIPE, text=True, env={**os.environ, "COOKIE_SECURE": "0"}) as server:
        try:
            port = int(server.stdout.readline())
            with sync_playwright() as playwright:
                options = {"executable_path": os.environ["CHROMIUM_PATH"]} if args.browser == "chromium" and "CHROMIUM_PATH" in os.environ else {}
                with getattr(playwright, args.browser).launch(**options) as browser:
                    result = {"browser": args.browser, "version": browser.version,
                              "observations": measure(browser, f"http://localhost:{port}", args.output)}
            result["evidence_errors"] = evidence_errors(result["observations"])
            (args.output / "observations.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
            if result["evidence_errors"]:
                raise SystemExit("\n".join(result["evidence_errors"]))
        finally:
            server.terminate()
            server.wait(timeout=5)


if __name__ == "__main__":
    main()
