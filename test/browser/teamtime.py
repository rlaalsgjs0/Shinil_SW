import os
import subprocess
import sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[2]
BETA_CODE = "test-only-browser-beta-code"
START_SERVER = """
import { openDb } from './db.mjs';
import { createApp } from './server.mjs';
const app = createApp(openDb(':memory:'), {requireBetaCode:true, betaCode:process.env.FIXTURE_BETA_CODE});
app.listen(0, '127.0.0.1', () => console.log('http://localhost:' + app.address().port));
"""


def post(page, url, data):
    response = page.request.post(url, data=data)
    assert response.ok, f"{response.status} {response.text()}"
    return response.json()


def create_project(page, base, name):
    return post(page, f"{base}/api/projects", {
        "name": name, "nickname": "방장", "beta_code": BETA_CODE,
    })


def verify_browser(browser, base, width):
    mobile = width == 390
    with browser.new_context(viewport={"width": width, "height": 900}, is_mobile=mobile,
                             has_touch=mobile, permissions=["clipboard-read", "clipboard-write"]) as owner, \
         browser.new_context() as guest_context, browser.new_context() as other_context:
        page = owner.new_page()
        guest = guest_context.new_page()
        other = other_context.new_page()
        errors = []
        for browser_page in (page, guest, other):
            browser_page.on("pageerror", lambda exc: errors.append(str(exc)))

        page.goto(base)
        page.get_by_role("link", name="시연 모드 시작").click()
        expect(page.locator("#demo-banner")).to_be_visible()
        expect(page.locator("header.page h1")).to_have_text("대시보드")
        expect(page.get_by_text("캠퍼스 길찾기 개선", exact=True).first).to_be_attached()
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=mine]:visible").click()
        expect(page).to_have_title("내 일정 · 팀타임")
        availability = page.locator("#personal-availability")
        expect(availability).to_have_js_property("open", False)
        expect(availability.locator("summary time")).to_have_count(2)
        toolbar = page.locator(".calendar-date-toolbar:visible")
        field = toolbar.locator("input[type=date]")
        field.fill("2026-12-30")
        expect(field).to_have_value("2026-12-30")
        expect(toolbar.locator(".calendar-range")).to_contain_text("2026.12.30" if mobile else "2026.12.28")
        next_button = toolbar.get_by_role("button",name="다음 날" if mobile else "다음 주",exact=True)
        prev_button = toolbar.get_by_role("button",name="이전 날" if mobile else "이전 주",exact=True)
        next_button.click()
        expect(field).to_have_value("2026-12-31" if mobile else "2027-01-06")
        prev_button.click()
        expect(field).to_have_value("2026-12-30")
        expect(toolbar.locator(".calendar-range")).to_contain_text("2026")
        assert toolbar.evaluate("el => el.scrollWidth <= el.clientWidth+1 && [...el.querySelectorAll('.calendar-arrow')].every(b => b.getBoundingClientRect().width >= 44)")
        toolbar.get_by_role("button",name="오늘",exact=True).click()
        today=page.evaluate("new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())")
        expect(field).to_have_value(today)
        nav = page.locator("nav[aria-label='프로젝트 메뉴']:visible")
        nav.locator("button[data-tab=dashboard]").click()
        widgets = page.locator(".dashboard-widget")
        expect(widgets.nth(4)).to_have_attribute("data-widget-id", "today-agenda")
        expect(widgets.nth(5)).to_have_attribute("data-widget-id", "urgent-own")
        page.locator("[data-action=open-availability]").click()
        expect(availability).to_have_js_property("open", True)
        expect(availability.locator(":scope > summary")).to_be_focused()
        availability.locator(".availability-days button").last.click()
        expect(availability.locator(".availability-days button").last).to_have_attribute("aria-pressed", "true")
        expect(availability).to_have_js_property("open", True)
        availability.locator(":scope > summary").click()
        expect(availability).to_have_js_property("open", False)
        nav.locator("button[data-tab=settings]").click()
        expect(page.get_by_role("heading", name="프로젝트 정보")).to_be_visible()
        expect(page.locator(".settings-members").get_by_role("heading", name="초대")).to_be_visible()
        expect(page.locator("#project-form [name=goal_date]")).to_be_editable()
        nav.locator("button[data-tab=mine]").click()
        expect(page.locator("#schedule-details > .schedule-main:first-child")).to_be_visible()
        expect(page.locator("#schedule-details #schedule-form")).to_have_count(0)
        page.get_by_role("button", name="일정 추가", exact=True).click()
        expect(page.locator("#schedule-form")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#schedule-form")).to_have_count(0)
        expect(page.get_by_role("heading", name="등록한 일정")).to_be_visible()
        assert page.evaluate("""async () => {
            await document.fonts.ready;
            return [...document.fonts].some(font => font.family.includes('Pretendard') && font.status === 'loaded');
        }""")
        assert page.locator("#copy-week-form").evaluate("""form => {
            const date = form.querySelector('input').getBoundingClientRect();
            const copy = form.querySelector('button').getBoundingClientRect();
            return date.top === copy.top && date.bottom === copy.bottom && date.height === 44;
        }""")
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=progress]").click()
        expect(page).to_have_title("진행 현황 · 팀타임")
        expect(page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible")).to_have_attribute("aria-current", "page")
        expect(page.locator("button[data-team-section=progress]")).to_have_attribute("aria-pressed", "true")
        search = page.get_by_label("제목 검색")
        search.fill("일치하지 않는 과제 이름")
        expect(page.get_by_text("‘일치하지 않는 과제 이름’ 검색과 필터 조건에 맞는 과제가 없습니다.")).to_be_visible()
        page.get_by_role("button", name="필터 초기화").click()
        expect(search).to_have_value("")
        expect(search).to_be_focused()
        expect(page.locator(".progress-results").get_by_text("층별 안내 화면 설계", exact=True)).to_be_visible()
        page.locator("button[data-team-section=tasks]").click()
        expect(page.locator("main[data-view=tasks] .task-title").get_by_text("층별 안내 화면 설계", exact=True)).to_be_visible()
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=team]").click()
        expect(page.get_by_text("프로토타입 중간 점검", exact=True)).to_be_visible()
        page.get_by_role("button", name="추천 찾기").click()
        page.get_by_role("button", name="이 시간으로 회의 확정").first.click()
        meeting_form = page.locator("#meeting-form")
        meeting_form.locator("[name=title]").fill("시연으로 확정한 회의")
        meeting_form.get_by_role("button", name="회의 확정", exact=True).click()
        expect(page.locator(".meeting-item").get_by_text("시연으로 확정한 회의")).to_be_visible()
        project_before = page.request.get(f"{base}/demo/api/me").json()["project_id"]
        page.reload()
        assert page.request.get(f"{base}/demo/api/me").json()["project_id"] == project_before
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="시연 초기화").click()
        expect(page.locator("header.page h1")).to_have_text("대시보드")
        assert page.request.get(f"{base}/demo/api/me").json()["project_id"] != project_before
        assert page.request.get(f"{base}/api/me").json() is None
        page.get_by_role("link", name="시연 나가기").click()
        form = page.locator("#create-form")
        form.locator("[name=beta_code]").fill("invalid")
        form.locator("[name=name]").fill("기존 업무 팀")
        form.locator("[name=nickname]").fill("방장")
        form.get_by_role("button", name="프로젝트 생성").click()
        expect(page.locator("#toast")).to_contain_text("팀 생성 코드를 확인")
        beta_error = form.locator("#create-form-error")
        expect(beta_error).to_be_visible()
        expect(beta_error).to_contain_text("팀 생성 코드를 확인")
        expect(form.locator("[name=beta_code]")).to_be_focused()
        expect(form.locator("[name=beta_code]")).to_have_attribute("aria-invalid", "true")
        expect(form.locator("[name=beta_code]")).to_have_attribute("aria-describedby", "create-form-error")
        expect(form.locator("[name=name]")).to_have_value("기존 업무 팀")
        form.locator("[name=beta_code]").fill(BETA_CODE)
        expect(beta_error).to_be_hidden()
        expect(form.locator("[name=beta_code]")).not_to_have_attribute("aria-invalid", "true")
        form.get_by_role("button", name="프로젝트 생성").click()
        expect(page.get_by_role("heading", name="접속 정보 보관")).to_be_visible()
        expect(page.locator("#auth-title")).to_be_focused()
        expect(page.locator(".auth-credential-group")).to_have_count(2)
        expect(page.locator(".auth-credentials button:not(.ghost)")).to_have_count(1)
        assert page.locator(".auth-credentials").evaluate("""el => {
            const groups=[...el.querySelectorAll(".auth-credential-group")];
            return groups.every(group=>group.scrollWidth<=group.clientWidth+1) &&
                groups[0].querySelector(".recovery") && groups[1].querySelector(".auth-invite-code") &&
                [...el.querySelectorAll("button")].every(b=>b.getBoundingClientRect().height>=44) &&
                el.lastElementChild.dataset.action==="enter";
        }""")
        recovery = page.get_by_role("button", name="복구 코드 복사").get_attribute("data-copy")
        page.get_by_role("button", name="프로젝트로 이동").click()
        expect(page.locator("header.page h1")).to_have_text("대시보드")

        me = page.request.get(f"{base}/api/me").json()
        project_id = me["project_id"]
        project_url = f"{base}/api/projects/{project_id}"
        day = "2099-11-25"
        post(page, project_url + "/confirmations", {"start_date": day, "end_date": day})
        meeting = post(page, project_url + "/meetings", {
            "title": "공유 링크 검증 회의", "date": day, "start": "09:00", "end": "09:30",
            "from": 540, "to": 570, "duration": 30, "startDate": day, "endDate": day,
            "weekends": True, "selected": [me["id"]],
        })
        other_team = create_project(other, base, "다른 업무 팀")

        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=tasks]").click()
        page.get_by_role("button", name="내 할 일", exact=True).click()
        expect(page).to_have_url(base + "/#tab=team&section=tasks&view=mine")
        page.reload()
        mine = page.get_by_role("button", name="내 할 일", exact=True)
        expect(mine).to_have_attribute("aria-pressed", "true")
        page.go_back()
        expect(page.get_by_role("button", name="전체 과제", exact=True)).to_have_attribute(
            "aria-pressed", "true"
        )
        page.go_forward()
        expect(mine).to_have_attribute("aria-pressed", "true")

        page.goto(base + "/#tab=tasks&view=mine")
        expect(mine).to_have_attribute("aria-pressed", "true")
        page.goto(base + "/#tab=progress")
        expect(page.locator("button[data-team-section=progress]")).to_have_attribute("aria-pressed", "true")
        expect(page.get_by_label("제목 검색")).to_be_visible()
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=team]").click()
        card = page.locator("#meeting-" + meeting["id"])
        expect(card).to_be_visible()
        card.get_by_role("button", name="회의 정보 복사").click()
        expect(page.locator("#toast")).to_contain_text("회의 정보를 복사")
        link = page.evaluate("navigator.clipboard.readText()").split("팀타임 회의: ")[1]
        assert link == f"{base}/#tab=team&project={project_id}&meeting={meeting['id']}"
        page.goto(link)
        expect(card).to_be_focused()
        page.reload()
        expect(card).to_be_focused()

        other.goto(link)
        expect(other.locator("#toast")).to_contain_text("다른 프로젝트")
        expect(other.get_by_text("공유 링크 검증 회의")).to_have_count(0)
        guest.goto(link)
        expect(guest.locator(".auth-head [role=status]")).to_contain_text("해당 팀 계정")

        page.goto(f"{base}/#invite={other_team['inviteCode']}")
        expect(page.get_by_text("기존 업무 팀", exact=False)).to_be_visible()
        page.get_by_label("내 닉네임").fill("새 조원")
        join = page.get_by_role("button", name="참여하고 시간 입력")
        join.click()
        assert page.request.get(f"{base}/api/me").json()["project_id"] == project_id
        page.get_by_role("checkbox", name="새 팀으로 전환합니다.").check()
        join.click()
        expect(page.locator("header.page h1")).to_have_text("내 일정")
        assert page.request.get(f"{base}/api/me").json()["project_id"] == other_team["projectId"]

        guest.locator("#recover-form [name=code]").fill("invalid-recovery-code")
        guest.get_by_role("button", name="복구하기").click()
        expect(guest.locator("#recover-form-error")).to_contain_text("복구 코드를 확인")
        expect(guest.locator("#recover-form [name=code]")).to_be_focused()
        expect(guest.locator("#recover-form [name=code]")).to_have_attribute("aria-describedby", "recover-form-error")
        guest.locator("#recover-form [name=code]").fill(recovery)
        expect(guest.locator("#recover-form-error")).to_be_hidden()
        guest.get_by_role("button", name="복구하기").click()
        expect(guest.locator("#auth-title")).to_be_focused()
        expect(guest.locator(".auth-credential-group")).to_have_count(1)
        guest.get_by_role("button", name="프로젝트로 이동").click()
        expect(guest.locator("#meeting-" + meeting["id"])).to_be_focused()
        assert not errors, errors
        print(f"Chromium {width}px: demo, beta access, navigation, meeting links, invite switch and recovery passed.")


def verify_layout(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 900}) as context:
        page = context.new_page()
        page.goto(base)
        auth = page.locator(".auth-workspace")
        expect(auth).to_be_visible()
        assert auth.evaluate("""el => Math.abs(el.getBoundingClientRect().width - Math.min(document.documentElement.clientWidth - 32, 1060)) <= 1"""), (width, "authentication workspace width")
        auth_checks = auth.evaluate("""el => {
            const style=getComputedStyle(el), inset=innerWidth<=650?16:24,
                cards=[...el.querySelectorAll(".auth-card")], inputs=[...el.querySelectorAll("input:not([type=hidden]),textarea")],
                buttons=[...el.querySelectorAll("button,.button-link")];
            return {
                inset:parseFloat(style.marginTop)===inset,
                columns:style.gridTemplateColumns.split(" ").length===(innerWidth<=850?1:2),
                cards:cards.length===3 && cards.every(card=>getComputedStyle(card).rowGap==="12px" &&
                    card.scrollWidth<=card.clientWidth+1 && getComputedStyle(card.querySelector("h2")).fontSize==="17px" &&
                    [...card.children].filter(child=>!child.hidden).every(child=>getComputedStyle(child).marginBlockStart==="0px")),
                fields:inputs.every(field=>getComputedStyle(field).fontSize==="16px" && field.clientWidth<=field.closest("label").clientWidth+1),
                controls:buttons.every(b=>getComputedStyle(b).fontSize==="14px" && b.getBoundingClientRect().height>=44),
                document:document.documentElement.scrollWidth<=innerWidth+1
            };
        }""")
        assert all(auth_checks.values()), (width, "access form roles, card spacing and responsive geometry", auth_checks)
        banner = page.locator("#demo-banner")
        expect(banner).to_be_hidden()
        page.get_by_role("link", name="시연 모드 시작").click()
        expect(page.locator("header.page h1")).to_have_text("대시보드")
        expect(banner).to_be_visible()
        assert banner.evaluate("""el => {
            const style = getComputedStyle(el), note = el.querySelector(".demo-banner-note"),
                controls = [...el.querySelectorAll(".demo-banner-actions > :is(button, a)")];
            return style.columnGap === "16px" &&
                parseFloat(style.paddingInlineStart) === (innerWidth <= 650 ? 16 : 24) &&
                getComputedStyle(note).fontSize === "13px" && controls.length === 2 &&
                controls.every(c => getComputedStyle(c).fontSize === "14px" &&
                    c.getBoundingClientRect().height >= 44 && c.getBoundingClientRect().width >= 44);
        }"""), (width, "demo banner spacing, text roles and hit targets")
        assert banner.evaluate("""el => {
            const fits = () => {
                const outer = el.getBoundingClientRect();
                const pieces = [...el.querySelectorAll(".demo-banner-meta, .demo-banner-actions, .demo-banner-actions > *")];
                return el.scrollWidth <= el.clientWidth + 1 && pieces.every(node => {
                    const r = node.getBoundingClientRect();
                    return r.left >= outer.left - 1 && r.right <= outer.right + 1 &&
                        r.top >= outer.top - 1 && r.bottom <= outer.bottom + 1 &&
                        node.scrollWidth <= node.clientWidth + 1;
                });
            };
            if (!fits()) return false;
            // Also check the standalone toolbar with enlarged text and mirrored direction
            // at the narrowest and representative desktop widths. Restore the app immediately.
            if (![320, 1440].includes(innerWidth)) return true;
            const root = document.documentElement, oldDir = root.getAttribute("dir"),
                oldSize = root.style.fontSize;
            try {
                root.setAttribute("dir", "rtl");
                root.style.fontSize = "200%";
                return fits();
            } finally {
                if (oldDir === null) root.removeAttribute("dir"); else root.setAttribute("dir", oldDir);
                root.style.fontSize = oldSize;
            }
        }"""), (width, "demo banner wraps without clipping")
        expect(page.locator(".version-switch")).to_have_count(0)
        actions = page.locator("header.page .page-actions > button")
        expect(actions).to_have_count(3)
        assert actions.evaluate_all("buttons => buttons.every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44)")
        availability = page.locator(".dashboard-availability .availability-summary")
        expect(availability.get_by_role("heading", name="가용 시간", exact=True)).to_be_visible()
        expect(availability.locator(".availability-summary-count")).to_contain_text("명 제출")
        expect(availability.locator(".availability-summary-period time")).to_have_count(2)
        assert availability.evaluate("""card => {
            const title=card.querySelector("h2"), meta=card.querySelector(".availability-summary-meta"),
                actions=card.querySelector(".availability-summary-actions");
            const t=title.getBoundingClientRect(), m=meta.getBoundingClientRect(), a=actions.getBoundingClientRect(),
                c=card.getBoundingClientRect();
            const font=el=>parseFloat(getComputedStyle(el).fontSize);
            return t.right <= m.left && Math.abs((t.top+t.bottom)/2-(m.top+m.bottom)/2)<=1 &&
                font(title)>font(meta.querySelector(".availability-summary-count")) &&
                font(meta.querySelector(".availability-summary-count"))>font(meta.querySelector(".availability-summary-period")) &&
                a.right<=c.right+1 && card.scrollWidth<=card.clientWidth+1 &&
                [...actions.querySelectorAll("button")].every(b=>b.getBoundingClientRect().height>=44);
        }"""), (width, "availability title, metadata, action layout")
        # Assert the computed type roles rather than just the declared CSS tokens.
        assert page.locator("main[data-view=dashboard]").evaluate("""main => {
            const style=el=>getComputedStyle(el), size=el=>parseFloat(style(el).fontSize),
                headings=[...main.querySelectorAll(".dashboard-widget .card h2")],
                stats=[...main.querySelectorAll(".dashboard-metric .stat")],
                details=[...main.querySelectorAll(".metric-detail:not(:empty)")],
                charts=[...main.querySelectorAll(".task-status-chart .row, .member-chart .row")],
                buttons=[...main.querySelectorAll(".dashboard-toolbar button,.dashboard-availability button,.dashboard-metric .metric-action")],
                bars=[...main.querySelectorAll(".task-status-chart progress,.member-chart progress")],
                same=(els,prop)=>els.length>0&&els.every(el=>style(el)[prop]===style(els[0])[prop]);
            return headings.length>=6 && stats.length>=4 && same(headings,"fontSize") &&
                same(headings,"fontWeight") && headings.every(el=>style(el).fontWeight==="700") &&
                same(stats,"fontSize") && stats.every(el=>style(el).fontWeight==="700" &&
                    style(el).fontVariantNumeric.includes("tabular-nums") && size(el)>size(headings[0])) &&
                details.every(el=>size(el)>=13 && size(el)<size(headings[0])) &&
                charts.length>0 && charts.every(el=>size(el)===14 &&
                    style(el.lastElementChild).fontVariantNumeric.includes("tabular-nums") &&
                    style(el.lastElementChild).fontWeight==="600") &&
                buttons.every(el=>size(el)===14 && style(el).fontWeight==="600") &&
                bars.length>0 && bars.every(el=>el.getBoundingClientRect().height===8) &&
                size(main.querySelector("#page-title"))>size(main.querySelector(".availability-summary h2")) &&
                size(main.querySelector(".availability-summary h2"))>size(headings[0]);
        }"""), (width, "dashboard typography roles")
        chart_signature = """bars => bars.map(el => {
            const style = getComputedStyle(el);
            return [el.className, style.accentColor, style.backgroundColor,
                el.getBoundingClientRect().height, el.getAttribute("aria-label")];
        })"""
        status_bars = page.locator("main .task-status-chart progress")
        expect(status_bars).to_have_count(6)
        dashboard_status_bars = status_bars.evaluate_all(chart_signature)
        assert len({bar[1] for bar in dashboard_status_bars}) >= 4
        assert all(bar[3] == 8 and bar[4] for bar in dashboard_status_bars)
        dashboard_member_bars = page.locator("main .member-chart progress").evaluate_all(chart_signature)
        assert dashboard_member_bars and all(bar[3] == 8 and bar[4] for bar in dashboard_member_bars)
        menu = page.locator("nav[aria-label='프로젝트 메뉴']:visible button")
        expect(menu).to_have_text(["대시보드", "내 일정", "팀 일정", "설정"])
        for tab, title in (("dashboard", "대시보드"), ("mine", "내 일정"),
                           ("team-overview", "팀 일정 대시보드"), ("team", "팀 시간표·회의"),
                           ("tasks", "과제·역할"), ("progress", "진행 현황"), ("settings", "설정")):
            parent = "team-overview" if tab in ("team", "tasks", "progress") else tab
            if tab in ("team", "tasks", "progress"):
                page.locator(f"button[data-team-section={tab}]").click()
            else:
                page.locator(f"nav[aria-label='프로젝트 메뉴']:visible button[data-tab={tab}]:visible").click()
            expect(page.locator("#page-title")).to_have_text(title)
            expect(page.locator(".workspace-bar, .workspace-project, .workspace-role")).to_have_count(0)
            expect(page.locator(".workspace-pane > main:first-child")).to_have_count(1)
            expect(page.locator(".sidebar-project .project-name")).not_to_be_empty()
            expect(page.locator(".account-identity small")).not_to_be_empty()
            expect(page.locator(f"nav[aria-label='프로젝트 메뉴']:visible button[data-tab={parent}]:visible")).to_have_attribute("aria-current", "page")
            expect(menu).to_have_count(4)
            if parent == "team-overview":
                expect(page.locator("button[data-team-section]")).to_have_text(["요약", "시간표·회의", "과제·역할", "진행 현황"])
                expect(page.locator(f"button[data-team-section={tab}]")).to_have_attribute("aria-pressed", "true")
                assert page.locator("button[data-team-section]").evaluate_all(
                    "buttons => buttons.every(b => b.getBoundingClientRect().height >= 44 && b.scrollWidth <= b.clientWidth + 1)"
                ), (width, tab, "team section navigation")
            # The dashboard role tokens must also govern every peer workspace view.
            mismatches = page.locator("main[data-view]").evaluate("""main => {
                const css=el=>getComputedStyle(el), size=el=>parseFloat(css(el).fontSize),
                    visible=selector=>[...main.querySelectorAll(selector)].filter(el=>el.getClientRects().length),
                    errors=[],
                    check=(selector,px,weight)=>{
                        for(const el of visible(selector)){
                            if(size(el)!==px || (weight && css(el).fontWeight!==weight))
                                errors.push([selector,el.className,el.textContent.trim().slice(0,45),size(el),css(el).fontWeight]);
                        }
                    };
                const title=main.querySelector("#page-title");
                if(size(title)<28 || size(title)>32 || css(title).fontWeight!=="700") errors.push(["page title",size(title),css(title).fontWeight]);
                const headings=".card h2:not(.availability-summary h2)";
                if(main.dataset.view!=="dashboard" && !visible(headings).length) errors.push(["missing card headings"]);
                check(headings,17,"700");
                check("button:not(.calendar-event,.calendar-hour,.heat,.help-tip-trigger,.section-info-trigger,.task-title,.dashboard-item)",14,"600");
                check(".dashboard-item",15,"600");
                check("input:not([type=checkbox],[type=radio],[type=hidden]),select,textarea",16,"400");
                check(".tiny,.task-meta",13);
                check(".task-title",15,"700");
                check(".calendar-event-title",13,"600");
                for(const label of visible(".calendar-controls label")){
                    if(css(label).whiteSpace!=="nowrap" || label.scrollWidth>label.clientWidth+1)
                        errors.push(["calendar date label",label.textContent.trim(),label.clientWidth,label.scrollWidth]);
                }
                return errors;
            }""")
            assert not mismatches, (width, tab, "shared typography roles", mismatches)
            # Inspect actual component geometry and keep compact/time-grid exceptions explicit.
            geometry = page.locator("main[data-view]").evaluate("""main => {
                const errors=[], css=el=>getComputedStyle(el),
                    visible=sel=>[...main.querySelectorAll(sel)].filter(el=>el.getClientRects().length),
                    check=(sel,rule)=>{for(const el of visible(sel)) if(!rule(el,css(el),el.getBoundingClientRect()))
                        errors.push([sel,el.className,css(el).borderRadius,css(el).borderTopWidth,el.clientWidth,el.clientHeight]);};
                check(".card",(el,s)=>s.borderTopLeftRadius==="14px" && s.borderTopWidth==="1px");
                check(".page-actions>button",(el,s,r)=>r.width===44 && r.height===44 && s.borderTopLeftRadius==="8px");
                check(".page-actions svg",(el,s,r)=>r.width===20 && r.height===20 && s.strokeWidth==="2px");
                check(".help-tip-trigger svg",(el,s,r)=>r.width===18 && r.height===18 && s.strokeWidth==="1.5px");
                check(".help-tip-trigger",(el,s,r)=>r.width===(innerWidth<=850?44:24) && r.height===r.width);

                check(".task-more>summary",(el,s,r)=>r.width===(innerWidth<=850?44:36) && r.height===r.width && s.borderTopLeftRadius==="8px");
                check(".task-more>summary svg",(el,s,r)=>r.width===20 && r.height===20);
                check("input:not([type=checkbox],[type=radio],[type=color],[type=hidden]),select,textarea",(el,s,r)=>s.borderTopWidth==="1px" && s.borderTopLeftRadius==="8px" && r.height>=44);
                return errors;
            }""")
            assert not geometry, (width, tab, "shared control geometry", geometry)
            if tab in ("mine", "team"):
                calendars = page.locator("main[data-view] .calendar-scroll:visible")
                assert calendars.count() > 0, (width, tab, "calendar must be visible")
                assert calendars.evaluate_all("""items => items.every(el => {
                    const css = node => getComputedStyle(node), mobile = innerWidth <= 850;
                    const header = el.querySelector(".calendar-header"), body = el.querySelector(".calendar-body");
                    const single = el.classList.contains("calendar-single");
                    const columns = node => css(node).gridTemplateColumns;
                    return Math.abs(parseFloat(css(el).maxHeight) - (mobile ? innerHeight * .6 : 700)) <= 1 &&
                        (!mobile || css(el).minHeight === "320px") &&
                        css(header).minWidth === (single ? "0px" : "658px") &&
                        css(body).minWidth === css(header).minWidth &&
                        columns(header).startsWith("56px ") && columns(body) === columns(header);
                })"""), (width, tab, "shared calendar scroll sizing and axis alignment")
            # Check rendered component states, not only token declarations.
            state_errors = page.locator("main[data-view]").evaluate("""main => {
                const errors = [], css = el => getComputedStyle(el);
                const visible = sel => [...main.querySelectorAll(sel)].filter(el => el.getClientRects().length);
                for (const el of visible("button:disabled")) {
                    if (css(el).cursor !== "not-allowed" || Math.abs(parseFloat(css(el).opacity)-.45)>.01)
                        errors.push(["disabled button", el.textContent.trim(), css(el).cursor, css(el).opacity]);
                }
                const probe = document.createElement("span");
                probe.style.color = "var(--muted)";
                main.append(probe);
                const muted = css(probe).color;
                probe.remove();
                for (const el of visible(".empty")) {
                    if (css(el).color !== muted)
                        errors.push(["empty state color", el.textContent.trim().slice(0,45), css(el).color]);
                }
                return errors;
            }""")
            assert not state_errors, (width, tab, "shared component states", state_errors)
            if tab == "team-overview":
                overview = page.locator(".team-overview")
                expect(overview.get_by_role("heading", name="주간 팀 시간표")).to_be_visible()
                expect(overview.get_by_role("heading", name="과제 현황")).to_be_visible()
                expect(overview.locator(".team-overview-week li")).to_have_count(7)
                expect(overview.locator(".team-summary-heat-track")).to_have_count(7)
                assert overview.locator(".team-summary-heat-track").evaluate_all("""tracks =>
                    tracks.every(track => track.children.length === 48 &&
                        getComputedStyle(track).gridTemplateColumns.split(" ").length === 48)
                """), (width, "summary heatmap preserves half-hour intervals")
                assert overview.locator(".task-status-chart progress").evaluate_all(chart_signature) == dashboard_status_bars
                assert overview.locator(".member-chart progress").evaluate_all(chart_signature) == dashboard_member_bars
                assert overview.locator(".team-summary-heat-axis > div").evaluate("""axis => {
                    const labels = [...axis.querySelectorAll("span")].filter(el => el.getClientRects().length);
                    const r = axis.getBoundingClientRect(), rects = labels.map(el => el.getBoundingClientRect());
                    return labels.length === (innerWidth <= 420 ? 3 : 5) &&
                        getComputedStyle(axis).fontSize === "13px" &&
                        labels.every(el => el.scrollWidth <= el.clientWidth + 1) &&
                        rects.every((box, i) => box.left >= r.left - 1 && box.right <= r.right + 1 &&
                            (i === 0 || box.left >= rects[i-1].right - 1));
                }"""), (width, "summary heat axis keeps readable labels without overlap")
                expect(page.locator("#team-timetable, #recommend-form, .task-board")).to_have_count(0)
                assert overview.evaluate("""el => [...el.children].every(card => card.scrollWidth <= card.clientWidth + 1)"""), width
                if width in (320, 1440):
                    expect(page).to_have_url(base + "/demo#tab=team")
                    overview.get_by_role("button", name="팀 시간표 자세히 보기").click()
                    expect(page).to_have_url(base + "/demo#tab=team&section=schedule")
                    expect(page.locator("#team-timetable")).to_be_visible()
                    expect(overview).to_have_count(0)
                    page.go_back()
                    expect(overview).to_be_visible()
                    overview.get_by_role("button", name="과제 현황 자세히 보기").click()
                    expect(page.locator("main[data-view=tasks]")).to_be_visible()
                    expect(overview).to_have_count(0)
                    menu.filter(has_text="팀 일정").click()
                    expect(overview).to_be_visible()
            if tab == "team":
                expect(page.locator(".team-overview")).to_have_count(0)
                expect(page.locator(".team-slot-layer")).to_have_count(7)
                assert page.locator(".team-slot-layer").evaluate_all("""tracks =>
                    tracks.every(track => track.querySelectorAll("button.heat").length === 48 &&
                        getComputedStyle(track).gridTemplateRows.split(" ").length === 48)
                """), (width, "team calendar preserves half-hour intervals")
                assert page.locator(".team-quick-nav").evaluate("""nav => {
                    const buttons=[...nav.querySelectorAll("button")], rects=buttons.map(b=>b.getBoundingClientRect());
                    return buttons.length===3 && rects.every(r=>r.height>=44 && r.top===rects[0].top) &&
                        buttons.every(b=>b.scrollWidth<=b.clientWidth+1);
                }"""), (width, "team quick navigation stays one row")
            if tab == "team":
                advanced = page.locator("#recommend-advanced")
                if not advanced.evaluate("el => el.open"):
                    advanced.locator(":scope > summary").click()
                body = advanced.locator(".recommend-advanced-body")
                expect(body).to_be_visible()
                spacing = body.evaluate("""el => {
                    const css = getComputedStyle(el);
                    const fields = el.querySelector(".form-row");
                    const attendees = el.querySelector(".recommend-attendees");
                    const options = el.querySelector(".recommend-options");
                    const rect = node => node.getBoundingClientRect();
                    const gap = (a,b) => rect(b).top - rect(a).bottom;
                    const near = (a,b) => Math.abs(a-b)<=1;
                    const errors = [];
                    if (css.rowGap !== "16px") errors.push("group token");
                    if (attendees) {
                        const legend = attendees.querySelector("legend");
                        const checks = attendees.querySelector(".member-checks");
                        if (!near(gap(fields,attendees),16)) errors.push("fields to attendees");
                        if (!near(gap(legend,checks),4)) errors.push("legend to choices");
                        if (!near(gap(attendees,options),16)) errors.push("attendees to options");
                    } else if (!near(gap(fields,options),16)) errors.push("fields to options");
                    for (const input of el.querySelectorAll("input[type=checkbox]")) {
                        const style = getComputedStyle(input);
                        if (style.marginTop !== "0px" || style.marginLeft !== "0px")
                            errors.push("checkbox default margin");
                    }
                    if (el.scrollWidth > el.clientWidth+1) errors.push("advanced form overflow");
                    return errors;
                }""")
                assert not spacing, (width, "recommendation spacing", spacing)
                advanced.locator(":scope > summary").click()
                expect(body).not_to_be_visible()
            if tab == "progress":
                expect(page.locator("#filter-search")).to_be_visible()
                expect(page.locator("#filter-status")).to_be_visible()
                expect(page.locator("#progress-advanced summary")).to_be_visible()
                expect(page.locator("#filter-priority")).not_to_be_visible()
                assert page.locator(".progress-results").evaluate("""results =>
                    results.firstElementChild.classList.contains("progress-task-results") &&
                    results.lastElementChild.classList.contains("progress-workload")
                """), (width, "filtered tasks precede workload")
                if width <= 650:
                    assert page.locator("#progress-filters").evaluate("""panel=>panel.getBoundingClientRect().height<=330"""), (width, "compact mobile filter panel")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), (width, tab, "document overflow")
            assert page.locator("main.main").evaluate("""main => {
                const style=getComputedStyle(main), inset=innerWidth<=650?16:24;
                const navHeight=Math.ceil(document.querySelector(".bottom-nav").getBoundingClientRect().height);
                return [style.paddingTop,style.paddingLeft,style.paddingRight].every(v=>parseFloat(v)===inset) &&
                    parseFloat(style.paddingBottom)===(innerWidth<=850?navHeight+16:inset);
            }"""), (width, tab, "workspace inset and measured navigation clearance")
            if width <= 850:
                buttons = page.locator(".bottom-nav button").evaluate_all(
                    """buttons => buttons.map(b => ({
                        label: b.textContent, height: b.getBoundingClientRect().height,
                        width: b.clientWidth, scrollWidth: b.scrollWidth
                    }))"""
                )
                assert all(b["height"] >= 44 and b["scrollWidth"] <= b["width"] + 1
                           for b in buttons), (width, tab, "mobile navigation", buttons)
        if width == 768:
            # The existing navigation breakpoint must also update without a rerender.
            page.set_viewport_size({"width": 851, "height": 900})
            page.wait_for_function("""() => document.querySelector(".bottom-nav").getBoundingClientRect().height===0 &&
                getComputedStyle(document.documentElement).getPropertyValue("--mobile-nav-height").trim()==="0px" """)
            page.set_viewport_size({"width": width, "height": 900})
            page.wait_for_function("""() => {
                const height=Math.ceil(document.querySelector(".bottom-nav").getBoundingClientRect().height);
                return height>0 && parseFloat(getComputedStyle(document.querySelector(".main")).paddingBottom)===height+16;
            }""")
        if width == 320:
            # Grow real navigation buttons beyond their ordinary one-line height.
            # Restore text and style before interacting with the menu again.
            nav = page.locator(".bottom-nav")
            original_height = nav.evaluate("el => el.getBoundingClientRect().height")
            saved = nav.evaluate("""el => [...el.querySelectorAll("button")].map(b => {
                const previous=[b.textContent,b.style.fontSize];
                b.textContent="프로젝트 팀 일정과 회의";
                b.style.fontSize="28px";
                return previous;
            })""")
            page.wait_for_function("""original => {
                const nav=document.querySelector(".bottom-nav"), height=Math.ceil(nav.getBoundingClientRect().height),
                    main=getComputedStyle(document.querySelector("main.main")),
                    root=getComputedStyle(document.documentElement), toast=getComputedStyle(document.querySelector("#toast"));
                return height>original && parseFloat(main.paddingBottom)===height+16 &&
                    parseFloat(root.scrollPaddingBlockEnd)===height && parseFloat(toast.bottom)===height+8;
            }""", arg=original_height)
            # A long unbroken toast must wrap above the now-taller navigation.
            page.locator("#toast").evaluate("""el => {
                const msg=document.createElement("div");msg.textContent="긴알림".repeat(80);el.replaceChildren(msg);
            }""")
            assert page.locator("#toast").evaluate("""el => {
                const nav=document.querySelector(".bottom-nav").getBoundingClientRect(), r=el.getBoundingClientRect();
                return r.left>=0&&r.right<=innerWidth&&r.bottom<=nav.top&&el.scrollWidth<=el.clientWidth+1;
            }"""), (width, "toast clears expanded navigation")
            page.locator("#toast").evaluate("el => el.replaceChildren()")
            nav.evaluate("""(el,saved) => [...el.querySelectorAll("button")].forEach((b,i)=>{
                [b.textContent,b.style.fontSize]=saved[i];
            })""", saved)
            page.wait_for_function("""() => {
                const h=Math.ceil(document.querySelector(".bottom-nav").getBoundingClientRect().height);
                return parseFloat(getComputedStyle(document.querySelector("main.main")).paddingBottom)===h+16;
            }""")
        page.locator("header.page [data-action='open-appearance']").click()
        modal = page.locator(".modal")
        expect(modal).to_be_visible()
        assert modal.evaluate("""el => {
            const gutter = parseFloat(getComputedStyle(el.parentElement).paddingTop);
            const expected = innerWidth <= 480 ? innerHeight - 2 * gutter : Math.min(innerHeight * .9, innerHeight - 2 * gutter);
            return Math.abs(parseFloat(getComputedStyle(el).maxHeight) - expected) <= 1;
        }"""), (width, "dialog viewport gutter")
        assert modal.evaluate("""modal => {
            const close=modal.querySelector('[data-action="close-modal"]'), icon=close.querySelector('svg'),
                r=close.getBoundingClientRect(), i=icon.getBoundingClientRect();
            return getComputedStyle(modal).borderTopLeftRadius==="14px" &&
                r.width===44 && r.height===44 && i.width===20 && i.height===20 &&
                getComputedStyle(icon).strokeWidth==="2px";
        }"""), (width, "dialog close geometry")
        assert modal.evaluate("""modal => {
            const css=el=>getComputedStyle(el), size=el=>parseFloat(css(el).fontSize);
            const heading=modal.querySelector("header h2"), choices=[...modal.querySelectorAll(".theme-option")];
            return heading && size(heading)===20 && css(heading).fontWeight==="700" &&
                choices.length===4 && choices.every(el=>size(el)===14 && css(el).fontWeight==="600");
        }"""), (width, "shared dialog typography")
        page.wait_for_function("""() => {
            const modal=document.querySelector(".modal"), header=modal.querySelector(":scope > header");
            return parseFloat(getComputedStyle(modal).scrollPaddingBlockStart)===Math.ceil(header.getBoundingClientRect().height)+12;
        }""")
        if width in (320,1440):
            # Stress only the dialog heading, then scroll a real theme option into view.
            # A static 80px offset cannot track a multi-line enlarged heading.
            page.set_viewport_size({"width": width, "height": 568})
            page.evaluate("document.documentElement.dir='rtl'")
            modal.locator("#modal-title").evaluate("""el => {
                el.textContent="접근성 및 화면 환경 설정을 위한 자세한 안내 제목입니다";
                el.style.fontSize="40px";
            }""")
            page.wait_for_function("""() => {
                const modal=document.querySelector(".modal"), header=modal.querySelector(":scope > header");
                return parseFloat(getComputedStyle(modal).scrollPaddingBlockStart)===Math.ceil(header.getBoundingClientRect().height)+12;
            }""")
            assert modal.evaluate("""el => {
                const header=el.querySelector(":scope > header"), close=header.querySelector("button"),
                    option=el.querySelectorAll(".theme-option")[2];
                option.scrollIntoView({block:"start",inline:"nearest"});
                const h=header.getBoundingClientRect(), c=close.getBoundingClientRect(),
                    r=option.getBoundingClientRect(), d=el.getBoundingClientRect();
                return h.height>80 && r.top>=h.bottom-1 && r.bottom<=d.bottom+1 &&
                    c.left>=d.left&&c.right<=d.right&&c.right<=header.querySelector("h2").getBoundingClientRect().left+1 &&
                    el.scrollWidth<=el.clientWidth+1;
            }"""), (width, "expanded mirrored modal heading and visible scroll target")
            page.evaluate("document.documentElement.removeAttribute('dir')")
        page.keyboard.press("Escape")
        expect(modal).to_have_count(0)
        expect(page.locator("header.page [data-action='open-appearance']")).to_be_focused()
        if width == 1440:
            page.locator("header.page [data-action='open-notices']").click()
            compact = page.locator(".modal .notice-toolbar button.small:visible")
            expect(compact).to_have_count(4)
            assert compact.evaluate_all("buttons => buttons.every(b => b.getBoundingClientRect().height >= 44)"), "desktop modal targets override compact workspace buttons"
            page.keyboard.press("Escape")
            expect(page.locator(".modal")).to_have_count(0)
        print(f"Chromium {width}px: four main menus and three team section layout checks passed.")

def verify_transient_controls(browser, base, width):
    with browser.new_context(viewport={"width":width,"height":720}, has_touch=width==320,
                             is_mobile=width==320) as context:
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda exc: errors.append(str(exc)))
        created=create_project(page,base,"보조 UI 검증")
        root=base+"/api/projects/"+created["projectId"]
        for title in ("첫 과제","둘째 과제"):
            post(page,root+"/tasks",{"title":title})
        page.goto(base+"/#tab=mine")
        trigger=page.locator(".calendar-panel-header .help-tip-trigger")
        expect(trigger).to_be_visible()
        panel=page.locator("#"+trigger.get_attribute("aria-controls"))
        expect(panel).to_be_hidden()
        trigger.focus()
        expect(trigger).to_have_attribute("aria-expanded","false")
        page.keyboard.press("Enter")
        expect(trigger).to_have_attribute("aria-expanded","true")
        expect(panel).to_be_visible()
        assert panel.evaluate("""el=>{
            const r=el.getBoundingClientRect(),nav=document.querySelector(".bottom-nav"),
                limit=nav.getClientRects().length?nav.getBoundingClientRect().top:innerHeight;
            const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=limit&&el.scrollWidth<=el.clientWidth+1&&el.contains(hit);
        }"""), (width,"help in viewport outside clipped calendar")
        page.keyboard.press("Tab")
        expect(panel).to_be_focused()
        page.keyboard.press("Escape")
        expect(trigger).to_be_focused()
        expect(panel).to_be_hidden()
        expect(trigger).to_have_attribute("aria-expanded","false")
        if width==320:
            # Tap, while mirrored and with enlarged text. The panel is allowed
            # to scroll vertically but not to cover the mobile navigation.
            page.evaluate("""()=>{document.documentElement.dir='rtl';document.documentElement.style.fontSize='200%'}""")
            trigger.tap()
            expect(panel).to_be_visible()
            assert panel.evaluate("""el=>{
                const r=el.getBoundingClientRect(),nav=document.querySelector(".bottom-nav").getBoundingClientRect();
                return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=nav.top&&el.scrollWidth<=el.clientWidth+1;
            }"""), "mirrored enlarged help fits its viewport"
            trigger.tap()
            expect(panel).to_be_hidden()
            page.evaluate("""()=>{document.documentElement.removeAttribute('dir');document.documentElement.style.fontSize=''}""")
        trigger.click()
        expect(panel).to_be_visible()
        page.locator(".schedule-conflicts .help-tip-trigger").click()
        expect(panel).to_be_hidden()
        expect(page.locator(".help-tip-trigger[aria-expanded=true]")).to_have_count(1)
        page.keyboard.press("Escape")
        # Native task summaries remain disclosures rather than virtual ARIA menus.
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=tasks]").click()
        summaries=page.locator(".task-more>summary")
        expect(summaries).to_have_count(2)
        first=summaries.first
        first.focus()
        page.keyboard.press("Space")
        expect(first.locator("..")).to_have_attribute("open","")
        page.keyboard.press("Tab")
        assert first.locator("..").evaluate("el=>el.contains(document.activeElement)")
        page.keyboard.press("Escape")
        expect(first).to_be_focused()
        expect(page.locator(".task-more[open]")).to_have_count(0)
        first.click()
        expect(first.locator("..")).to_have_attribute("open","")
        summaries.last.click()
        expect(page.locator(".task-more[open]")).to_have_count(1)
        expect(summaries.last.locator("..")).to_have_attribute("open","")
        if width==320:
            first.tap()
            expect(first.locator("..")).to_have_attribute("open","")
            summaries.last.tap()
            expect(summaries.last.locator("..")).to_have_attribute("open","")
            expect(page.locator(".task-more[open]")).to_have_count(1)
        page.locator("#page-title").click()
        expect(page.locator(".task-more[open]")).to_have_count(0)

        # Simulate a rejected settings save, then navigate without replacing
        # the error text or losing its semantic visual state.
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=settings]:visible").click()
        settings=page.locator("#project-form")
        expect(settings).to_be_visible()
        def reject_save(route):
            if route.request.method=="PATCH":
                route.fulfill(status=409,json={"error":"검증용 저장 오류 · 다시 시도하세요."})
            else:
                route.continue_()
        page.route(root,reject_save)
        page.clock.install()
        settings.get_by_role("button",name="설정 저장").click()
        expect(page.locator("#toast")).to_contain_text("검증용 저장 오류")
        expect(page.locator("#save-status")).to_have_class("save-status error")
        expect(page.locator("#toast-announcer")).to_have_text("검증용 저장 오류 · 다시 시도하세요.")
        page.clock.run_for(6100)
        expect(page.locator("#toast-dismiss")).to_be_visible()
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=dashboard]:visible").click()
        expect(page.locator("#page-title")).to_have_text("대시보드")
        expect(page.locator("#save-status")).to_have_class("save-status error")
        expect(page.locator("#toast-dismiss")).to_be_visible()
        page.locator("#toast-dismiss").focus()
        page.keyboard.press("Enter")
        expect(page.locator("#toast-dismiss")).to_have_count(0)
        expect(page.locator("#toast")).to_have_text("")
        page.unroute(root)
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=settings]:visible").click()
        settings.get_by_role("button",name="설정 저장").click()
        expect(page.locator("#save-status")).to_have_text("저장 완료")
        expect(page.locator("#save-status")).to_have_class("save-status")
        assert not errors,errors
        print(f"Chromium {width}px: explicit help, task disclosure and persistent save feedback passed.")


def verify_auth_narrow(browser, base):
    with browser.new_context(viewport={"width":320,"height":568}) as owner, \
         browser.new_context(viewport={"width":320,"height":568}) as guest_context:
        page=owner.new_page()
        guest=guest_context.new_page()
        project_name="긴프로젝트이름"*12
        project=create_project(page,base,project_name)
        # Invalid invitation link exposes a recovery action, not a broken form.
        guest.goto(base+"/#invite=invalid-preview")
        expect(guest.locator(".auth-invite")).to_have_attribute("data-auth-state","error")
        expect(guest.locator(".auth-invite [role=alert]")).to_be_visible()
        expect(guest.locator("#join-form")).to_have_count(0)
        guest.get_by_role("button",name="다른 코드로 참여 또는 계정 복구").click()
        expect(guest.locator(".auth-workspace")).to_be_visible()
        expect(guest.locator("#auth-title")).to_be_focused()
        # Bad manual invitation codes remain next to their field and do not erase the draft.
        form=guest.locator("#join-form")
        form.locator("[name=code]").fill("invalid-code")
        form.locator("[name=nickname]").fill("새 조원")
        form.get_by_role("button",name="참여하기").click()
        expect(form.locator("#join-form-error")).to_be_visible()
        expect(form.locator("[name=code]")).to_be_focused()
        expect(form.locator("[name=nickname]")).to_have_value("새 조원")
        # A valid, very long team name must wrap in both writing directions.
        url=base+"/#invite="+project["inviteCode"]
        guest.goto(url)
        expect(guest.locator(".auth-invite")).to_have_attribute("data-auth-state","ready")
        expect(guest.locator("#auth-title")).to_have_text(project_name+" 초대")
        guest.evaluate("""() => { document.documentElement.dir="rtl";document.documentElement.style.fontSize="200%"; }""")
        assert guest.locator(".auth-invite").evaluate("""el=>{
            const heading=el.querySelector("h1"),card=el.querySelector(".auth-card");
            return heading.scrollWidth<=heading.clientWidth+1 && card.scrollWidth<=card.clientWidth+1 &&
                [...card.querySelectorAll("button")].every(b=>b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().height>=44) &&
                document.documentElement.scrollWidth<=innerWidth+1;
        }"""), "long invitation title and actions at enlarged mirrored text size"
        guest.evaluate("""() => { document.documentElement.removeAttribute("dir");document.documentElement.style.fontSize=""; }""")
        guest.locator("#join-form [name=nickname]").fill("방장")
        guest.get_by_role("button",name="참여하고 시간 입력").click()
        expect(guest.locator("#join-form-error")).to_contain_text("이미 사용 중인 닉네임")
        expect(guest.locator("#join-form [name=nickname]")).to_be_focused()
        expect(guest.locator("#join-form [name=nickname]")).to_have_attribute("aria-invalid","true")
        guest.locator("#join-form [name=nickname]").fill("새 조원")
        guest.get_by_role("button",name="참여하고 시간 입력").click()
        expect(guest.locator("#page-title")).to_have_text("내 일정")
        expect(guest.locator("#page-title")).to_be_focused()
        # Already-joined invitation keeps the direct schedule action.
        page.goto(url)
        expect(page.get_by_role("button",name="이번 주 가능 시간 입력")).to_be_visible()
        expect(page.locator("#join-form")).to_have_count(0)
        page.get_by_role("button",name="이번 주 가능 시간 입력").click()
        expect(page.locator("#page-title")).to_have_text("내 일정")
        print("Chromium 320px: access errors, long mirrored invitation, joining and existing member passed.")


@contextmanager
def test_server():
    server = subprocess.Popen(
        ["node", "--input-type=module", "-e", START_SERVER], cwd=ROOT,
        stdout=subprocess.PIPE, text=True,
        env={**os.environ, "FIXTURE_BETA_CODE": BETA_CODE, "COOKIE_SECURE": "0"},
    )
    try:
        base = server.stdout.readline().strip()
        if not base.startswith("http://localhost:"):
            raise RuntimeError("Teamtime browser test server failed to start")
        yield base
    finally:
        server.terminate()
        server.wait(timeout=5)


def verify_workspace(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 900}) as context:
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        url = base + "/synthesis/ui/workspace.html"
        page.goto(url)
        expect(page.get_by_role("heading", name="TeamTime 시작하기")).to_be_visible()
        create_project(page, base, "신규 작업 공간 검증")
        page.reload()
        expect(page.locator(".tt-widget")).to_have_count(9)
        # Exercise the native candidate dialog with keyboard-only input.
        page.evaluate("""async () => {
            const {openDetail} = await import('/synthesis/ui/dialog.mjs');
            const trigger = document.createElement('button');
            trigger.id = 'ui-contract-dialog-trigger';
            trigger.className = 'tt-button';
            trigger.textContent = 'UI contract dialog';
            trigger.onclick = () => openDetail({title:'UI contract', content:'긴 내용 '.repeat(100)});
            document.querySelector('#content').prepend(trigger);
        }""")
        trigger = page.locator("#ui-contract-dialog-trigger")
        trigger.focus()
        page.keyboard.press("Enter")
        candidate_dialog = page.get_by_role("dialog", name="UI contract")
        expect(candidate_dialog).to_be_visible()
        expect(candidate_dialog.get_by_role("button", name="닫기")).to_be_focused()
        assert candidate_dialog.evaluate("el => el.getBoundingClientRect().width <= innerWidth && el.scrollWidth <= el.clientWidth + 1")
        page.keyboard.press("Escape")
        expect(candidate_dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        trigger.evaluate("el => el.remove()")
        page.get_by_role("button", name="편집", exact=True).click()
        page.get_by_role("button", name="기본 배치 복원").click()
        page.get_by_role("button", name="저장", exact=True).click()
        page.reload()
        expect(page.locator(".tt-widget")).to_have_count(9)
        for route, marker in (
            ("schedule", "내 일정 관리"),
            ("meetings", None),
            ("tasks", "과제 추가"),
            ("settings", "프로젝트 설정"),
            ("activity", "프로젝트 활동 기록"),
        ):
            page.goto(url + "#" + route)
            expect(page.get_by_text("데이터를 불러오는 중", exact=True)).to_have_count(0)
            if marker:
                expect(page.get_by_text(marker, exact=True).first).to_be_visible()
            else:
                expect(page.locator("#page-body form").first).to_be_visible()
            expect(page.get_by_text("데이터를 불러오지 못했습니다. 기존 화면에서 다시 접속하세요.")).to_have_count(0)
        page.goto(url + "#schedule")
        page.get_by_text("내 일정 관리", exact=True).click()
        page.get_by_text("일정 추가", exact=True).click()
        editor = page.locator("details").filter(has=page.locator("summary", has_text="일정 추가")).last
        editor.get_by_label("시작 시간").fill("09:00")
        editor.get_by_label("종료 시간").fill("10:00")
        editor.get_by_label("제목", exact=True).fill("반복 일정 검증")
        editor.get_by_label("수", exact=True).check()
        with page.expect_response(lambda res: res.request.method == "POST" and res.url.endswith("/schedules")) as created:
            editor.get_by_role("button", name="저장", exact=True).click()
        assert created.value.ok, created.value.text()
        expect(page.get_by_role("status").filter(has_text="일정 저장 완료")).to_be_visible()
        me = page.request.get(base + "/api/me").json()
        records = page.request.get(base + "/api/projects/" + me["project_id"] + "/schedules").json()
        assert sorted(s["day"] for s in records["schedules"] if s["title"] == "반복 일정 검증") == [1, 3]
        assert not errors, errors
        print(f"Chromium {width}px: synthesis workspace navigation and dashboard persistence passed.")


def verify_workspace_qa(browser, base):
    url = base + "/synthesis/ui/workspace.html"
    with browser.new_context(viewport={"width": 320, "height": 768}) as owner, \
         browser.new_context() as first, browser.new_context() as second:
        page = owner.new_page()
        guest_a = first.new_page()
        guest_b = second.new_page()
        project = create_project(page, base, "QA 협업")
        for guest, nickname in ((guest_a, "민"), (guest_b, "준")):
            post(guest, base + "/api/join", {"code": project["inviteCode"], "nickname": nickname})
        api = base + "/api/projects/" + project["projectId"]
        today = datetime.now(ZoneInfo("Asia/Seoul")).date()
        monday = (today + timedelta(days=7 - today.weekday())).isoformat()
        for member in (page, guest_a, guest_b):
            post(member, api + "/confirmations", {"start_date": monday, "end_date": monday})
        post(page, api + "/tasks", {"title": "새로고침해도 남는 카드"})

        page.bring_to_front()
        page.clock.install()
        page.goto(url + "#tasks")
        card = page.locator("#page-body section article").get_by_text("새로고침해도 남는 카드")
        expect(card).to_be_visible()
        page.reload()
        expect(card).to_be_visible()

        page.goto(url + "#schedule")
        page.locator('a[href="#content"]').focus()
        page.keyboard.press("Enter")
        expect(page).to_have_url(url + "#schedule")
        expect(page.locator("#content")).to_be_focused()
        page.get_by_text("내 일정 관리", exact=True).click()
        page.get_by_text("일정 추가", exact=True).click()
        editor = page.locator("#personal-schedule-editor details").first
        editor.get_by_label("제목", exact=True).fill("보존할 제목")
        page.get_by_role("button", name="월간", exact=True).click()
        expect(editor.get_by_label("제목", exact=True)).to_have_value("보존할 제목")
        editor.get_by_label("종류").select_option("date")
        expect(editor.get_by_label("반복 일정 유지")).to_be_checked()

        pending = []
        ranged_schedules = api + "/schedules?*"
        page.route(ranged_schedules, lambda route: pending.append(route))
        with page.expect_request(lambda request: request.url.startswith(api + "/schedules?")):
            page.goto(url + "#meetings")
        proposer = page.locator("#page-body form")
        expect(proposer.get_by_role("button", name="추천 찾기")).to_be_enabled()
        proposer.get_by_role("checkbox", name="준", exact=True).evaluate(
            "checkbox => { for(let i=0;i<5;i++)checkbox.click(); }"
        )
        assert len(pending) == 1
        assert "start_date=" in pending[0].request.url and "end_date=" in pending[0].request.url
        pending[0].continue_()
        expect(page.locator(".tt-heatmap")).to_be_visible()
        page.unroute(ranged_schedules)
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        page.get_by_role("button", name="다음 주", exact=True).click()
        proposer.get_by_role("checkbox", name="준", exact=True).check()
        for field, value in (("시작일", monday), ("종료일", monday), ("검색 시작", "11:00"), ("검색 종료", "12:00")):
            proposer.get_by_label(field, exact=True).fill(value)
        proposer.get_by_role("checkbox", name="준", exact=True).uncheck()
        proposer.get_by_role("button", name="추천 찾기", exact=True).click()
        confirm = page.get_by_role("button", name="확정", exact=True)
        expect(confirm).to_be_visible()
        expect(page.get_by_text("참석자: 방장, 민", exact=True)).to_be_visible()
        expect(page.locator(".tt-heatmap")).to_be_visible()
        schedule_requests = []
        def track_schedules(request):
            if request.method == "GET" and request.url.startswith(api + "/schedules"):
                schedule_requests.append(request.url)
        page.on("request", track_schedules)
        proposer.get_by_role("checkbox", name="민", exact=True).uncheck()
        proposer.get_by_role("checkbox", name="준", exact=True).check()
        expect(confirm).to_have_count(0)
        expect(page.locator(".tt-heatmap")).to_be_visible()
        assert schedule_requests == []
        page.remove_listener("request", track_schedules)
        proposer.get_by_role("button", name="추천 찾기", exact=True).click()
        expect(page.get_by_text("참석자: 방장, 준", exact=True)).to_be_visible()
        at_eleven = page.locator(".tt-heatmap tr").filter(has=page.get_by_role("rowheader", name="11:00", exact=True)).locator("td").first
        expect(at_eleven).to_have_text("2/2")
        page.get_by_role("textbox", name="회의 제목", exact=True).fill("QA 회의")
        confirm.click()
        expect(at_eleven).to_have_text("0/2")
        stored = page.request.get(api + "/meetings").json()
        assert set(stored[0]["attendees"]) == {p.request.get(base+"/api/me").json()["id"] for p in (page, guest_b)}
        page.get_by_text("회의 수정", exact=True).click()
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="회의 취소", exact=True).click()
        expect(at_eleven).to_have_text("2/2")

        proposer.get_by_role("button", name="추천 찾기", exact=True).click()
        expect(confirm).to_be_enabled()
        title = page.get_by_role("textbox", name="회의 제목", exact=True)
        title.fill("보존할 회의 제목")
        post(guest_b, api + "/schedules", {
            "kind": "date", "date": monday, "start_min": 660, "end_min": 720,
            "status": "unavailable", "preserve_weekly": True,
        })
        page.clock.run_for(15_100)
        expect(at_eleven).to_have_text("1/2")
        expect(confirm).to_be_disabled()
        expect(title).to_have_value("보존할 회의 제목")
        expect(proposer.get_by_label("시작일", exact=True)).to_have_value(monday)
        expect(proposer.get_by_role("checkbox", name="준", exact=True)).to_be_checked()

        page.goto(url + "#settings")
        name = page.get_by_label("이름", exact=True)
        expect(name).to_have_value("QA 협업")
        name.fill("저장하지 않은 입력")
        record = page.request.get(api).json()
        change = page.request.patch(api, data={"name": "다른 탭에서 수정", "version": record["version"]})
        assert change.ok, change.text()
        await_refresh = page.get_by_role("button", name="변경 사항 불러오기")
        page.clock.run_for(15_100)
        expect(await_refresh).to_be_visible()
        expect(name).to_have_value("저장하지 않은 입력")
        page.once("dialog", lambda dialog: dialog.accept())
        await_refresh.click()
        expect(name).to_have_value("다른 탭에서 수정")
    print("Chromium 320px: QA board reload, draft, meeting selection, heatmap, and project update passed.")


def verify_workspace_remaining_qa(browser, base):
    url = base + "/synthesis/ui/workspace.html"
    with browser.new_context(permissions=["clipboard-read", "clipboard-write"]) as context:
        page = context.new_page()
        page.goto(url)
        page.get_by_role("button", name="새 프로젝트 생성으로 이동").click()
        expect(page.get_by_label("프로젝트 이름", exact=True)).to_be_focused()
        page.get_by_label("프로젝트 이름", exact=True).fill("초대 링크 검증")
        creation = page.locator("form").filter(has=page.get_by_role("heading", name="새 프로젝트 생성"))
        creation.get_by_label("닉네임").fill("방장")
        creation.get_by_label("팀 생성 코드").fill(BETA_CODE)
        creation.get_by_role("button", name="프로젝트 생성", exact=True).click()
        page.get_by_role("button", name="초대 링크 복사").click()
        expect(page.get_by_role("status")).to_contain_text("복사했습니다.")
        invite = page.evaluate("navigator.clipboard.readText()")
        expect(page.get_by_label("초대 링크", exact=True)).to_have_value(invite)
        assert invite.startswith(base + "/#invite=")
        page.get_by_role("checkbox", name="코드를 안전하게 보관했습니다.").check()
        page.get_by_role("button", name="작업 공간 열기").click()
        expect(page.locator(".tt-widget").first).to_be_visible()
        me = page.request.get(base + "/api/me").json()
        root = base + "/api/projects/" + me["project_id"]

        with browser.new_context() as guest_context:
            guest = guest_context.new_page()
            guest.goto(invite)
            expect(guest.get_by_text("초대 링크 검증", exact=False).first).to_be_visible()

        task = post(page, root + "/tasks", {"title": "알림 검증"})
        post(page, root + "/roles", {"task_id": task["id"], "member_id": me["id"]})
        page.goto(url + "#activity")
        expect(page.get_by_text("새 담당 역할: 알림 검증")).to_be_visible()

        page.route(root + "/schedules", lambda route: route.abort())
        page.goto(url + "#schedule")
        expect(page.get_by_role("button", name="다시 불러오기")).to_be_visible()
        page.unroute(root + "/schedules")
        page.get_by_role("link", name="일정", exact=True).click()
        expect(page.get_by_text("내 일정 관리", exact=True)).to_be_visible()
    print("Chromium: invitation clipboard, activity body, and same-tab recovery passed.")


def verify_schedule_response_loss(browser, base):
    with browser.new_context() as context:
        page = context.new_page()
        project = create_project(page, base, "일정 응답 유실 검증")
        schedules = base + "/api/projects/" + project["projectId"] + "/schedules"
        page.goto(base + "/synthesis/ui/workspace.html#schedule")
        page.get_by_text("내 일정 관리", exact=True).click()
        page.get_by_text("일정 추가", exact=True).click()
        editor = page.locator("#personal-schedule-editor details").first
        title = editor.get_by_label("제목", exact=True)
        title.fill("먼저 저장된 일정")

        def discard_response(route):
            assert route.request.method == "POST"
            response = route.fetch()
            assert response.status == 201
            route.abort()

        page.route(schedules, discard_response, times=1)
        editor.get_by_role("button", name="저장", exact=True).click()
        expect(page.get_by_role("status").filter(has_text="서버에 연결할 수 없습니다")).to_be_visible()
        title.fill("다시 입력한 일정")
        with page.expect_response(lambda response: response.url == schedules and response.request.method == "POST") as retry:
            editor.get_by_role("button", name="저장", exact=True).click()
        assert retry.value.status == 409
        expect(title).to_have_value("다시 입력한 일정")
        expect(page.get_by_role("status").filter(has_text="이 요청은 이미 저장되었습니다")).to_be_visible()
        assert [s["title"] for s in page.request.get(schedules).json()["schedules"]] == ["먼저 저장된 일정"]


def verify_preview_direct_access(browser, base):
    with browser.new_context() as context:
        page = context.new_page()
        create_project(page, base, "버전 전환 검증")
        page.goto(base)
        before = page.request.get(base + "/api/me").json()
        page.goto(base + "/synthesis/ui/workspace.html")
        expect(page.locator(".tt-widget")).to_have_count(9)
        assert page.request.get(base + "/api/me").json() == before
        page.get_by_role("link", name="기존 버전", exact=True).click()
        expect(page.locator("header.page h1")).to_have_text("대시보드")
        page.goto(base + "/demo")
        page.goto(base + "/synthesis/ui/workspace.html?demo=1")
        expect(page).to_have_url(base + "/synthesis/ui/workspace.html?demo=1")
        page.get_by_role("link", name="기존 버전", exact=True).click()
        expect(page).to_have_url(base + "/demo")


def verify_themes(browser, base, width):
    with browser.new_context(viewport={"width":width,"height":900}) as context:
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda exc:errors.append(str(exc)))
        page.goto(base)
        expect(page.locator(".version-switch")).to_have_count(0)
        page.get_by_role("link",name="시연 모드 시작").click()
        expect(page.locator("#page-title")).to_have_text("대시보드")
        trigger=page.get_by_role("button",name="테마 설정",exact=True)
        trigger.focus()
        page.keyboard.press("Enter")
        dialog=page.get_by_role("dialog",name="테마 설정")
        expect(dialog).to_be_visible()
        expect(page.locator(".app-shell")).to_have_attribute("inert","")
        for theme in ("purple","blue","teal","dark"):
            option=dialog.locator(f'[data-theme-id="{theme}"]')
            option.focus()
            page.keyboard.press("Space")
            expect(option).to_have_attribute("aria-pressed","true")
            expect(dialog.locator('[aria-pressed="true"]')).to_have_count(1)
            expect(page.locator("html")).to_have_attribute("data-theme",theme)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
            assert page.evaluate("""() => {
                const s=getComputedStyle(document.documentElement);
                const lum=rgb=>{if(rgb.length===4)rgb='#'+rgb.slice(1).split('').map(x=>x+x).join('');const c=rgb.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722};
                const ratio=(a,b)=>{const x=lum(s.getPropertyValue(a).trim()),y=lum(s.getPropertyValue(b).trim());return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
                return ratio('--ink','--surface')>=4.5 && ratio('--muted','--surface')>=4.5 && ratio('--accent-ink','--accent-soft')>=4.5 && ratio('--accent','--color-white')>=4.5;
            }""")
        expect(dialog.locator('[data-theme-id=dark]')).to_be_focused()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        page.reload()
        expect(page.locator("#page-title")).to_have_text("대시보드")
        expect(page.locator("html")).to_have_attribute("data-theme","dark")
        assert page.locator(".card").first.evaluate("el => getComputedStyle(el).backgroundColor") == "rgb(29, 35, 48)"
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=mine]").click()
        expect(page.locator("#page-title")).to_have_text("내 일정")
        page.get_by_role("button",name="일정 추가",exact=True).click()
        expect(page.locator("#schedule-form")).to_be_visible()
        expect(page.locator(".modal")).to_have_css("background-color","rgb(29, 35, 48)")
        page.keyboard.press("Escape")
        trigger.click()
        page.locator('[data-theme-id=purple]').click()
        page.keyboard.press("Escape")
        expect(page.locator("html")).to_have_attribute("data-theme","purple")
        assert not errors,errors
        print(f"Chromium {width}px: appearance switching, contrast, keyboard, persistence and schedule dialog passed.")


def verify_legacy_workflow(browser, base):
    with browser.new_context(viewport={"width": 390, "height": 900}) as context:
        page = context.new_page()
        created = create_project(page, base, "기존 업무 흐름")
        root = base + "/api/projects/" + created["projectId"]
        me = page.request.get(base + "/api/me").json()
        a = post(page, root + "/tasks", {"title": "선행 작업 검증"})
        b = post(page, root + "/tasks", {"title": "후행 작업 검증"})
        post(page, root + "/roles", {"task_id": a["id"], "member_id": me["id"], "description": "조사"})
        post(page, root + "/roles", {"task_id": b["id"], "member_id": me["id"], "description": "정리"})
        page.goto(base + "/#tab=team&section=tasks&view=board")
        expect(page.get_by_role("heading", name="업무 흐름", exact=True)).to_be_visible()
        card = page.locator(".workflow-item").filter(has=page.get_by_role("heading", name="후행 작업 검증"))
        card.get_by_role("button", name="선행 과제", exact=True).click()
        modal = page.get_by_role("dialog")
        modal.locator("select[name=predecessor_id]").select_option(a["id"])
        modal.get_by_role("button", name="선행 관계 추가").click()
        expect(modal.get_by_role("button", name="선행 작업 검증 선행 관계 제거")).to_be_visible()
        modal.get_by_role("button", name="닫기").click()
        expect(page.get_by_role("region", name="보류", exact=True).get_by_role("heading", name="후행 작업 검증")).to_be_visible()
        card_a = page.locator(".workflow-item").filter(has=page.get_by_role("heading", name="선행 작업 검증"))
        card_a.locator(".role-status").select_option("done")
        expect(page.get_by_role("region", name="시작 전", exact=True).get_by_role("heading", name="후행 작업 검증")).to_be_visible()
        card.get_by_role("button", name="체크리스트 (0/0)").click()
        modal = page.get_by_role("dialog")
        modal.locator("#checklist-add input").fill("세부 작업 검증")
        modal.get_by_role("button", name="추가", exact=True).click()
        expect(modal.get_by_text("세부 작업 검증", exact=True)).to_be_visible()
        modal.get_by_role("button", name="완료", exact=True).click()
        expect(modal.get_by_role("button", name="완료 취소", exact=True)).to_be_visible()
        modal.get_by_role("button", name="닫기").click()
        card.get_by_role("button", name="빠른 편집", exact=True).click()
        modal.locator("select[name=priority]").select_option("high")
        modal.get_by_role("button", name="저장", exact=True).click()
        expect(card).to_contain_text("높음")
        card.locator("select[name=status]").select_option("doing")
        card.get_by_role("button", name="이동", exact=True).click()
        expect(page.locator('[data-workflow-lane="doing"]').get_by_role("heading", name="후행 작업 검증")).to_be_visible()
        card.get_by_role("button", name="활동 이력", exact=True).click()
        expect(modal.get_by_text("업무 흐름 이동", exact=False)).to_be_visible()
        modal.get_by_role("button", name="닫기").click()
        page.reload()
        expect(page.get_by_role("heading", name="업무 흐름", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.locator("button[data-team-section=progress]").click()
        details = page.locator("#progress-advanced")
        expect(details).not_to_have_attribute("open", "")
        expect(page.locator("#filter-dependency")).not_to_be_visible()
        details.locator("summary").focus()
        page.keyboard.press("Enter")
        expect(page.locator("#filter-dependency")).to_be_visible()
        page.locator("#filter-dependency").select_option("complete")
        expect(details).to_have_attribute("open", "")
        expect(details.locator("summary")).to_contain_text("1개 적용")
        expect(page.locator("#filter-dependency")).to_be_focused()

        expect(page.locator(".progress-results").get_by_text("선행 작업 검증", exact=True)).to_be_visible()
        expect(page.locator(".progress-results").get_by_text("후행 작업 검증", exact=True)).to_have_count(0)
        details.locator("summary").click()
        expect(page.locator("#filter-dependency")).not_to_be_visible()
        expect(details.locator("summary")).to_contain_text("1개 적용")
        # Closing the controls must not clear or hide the effect of the active filter.
        expect(page.locator(".progress-task-results").get_by_text("선행 작업 검증", exact=True)).to_be_visible()
        expect(page.locator(".progress-task-results").get_by_text("후행 작업 검증", exact=True)).to_have_count(0)
        page.locator("#progress-filters [data-action=filter-all]").click()
        expect(details.locator("summary")).not_to_contain_text("적용")
        expect(page.locator("#filter-dependency")).to_have_value("")
        expect(page.locator(".progress-task-results").get_by_text("후행 작업 검증", exact=True)).to_be_visible()



def verify_legacy_search(browser, base):
    with browser.new_context(viewport={"width":390,"height":900}) as context:
        page=context.new_page()
        created=create_project(page,base,"기존 통합 검색")
        root=base+"/api/projects/"+created["projectId"]
        parent=post(page,root+"/tasks",{"title":"상위 검색 과제"})
        child=post(page,root+"/tasks",{"title":"하위 검색 과제","parent_id":parent["id"]})
        comment=post(page,root+"/comments",{"task_id":child["id"],"body":"댓글 직접 이동 검증"})
        milestone=post(page,root+"/milestones",{"title":"마일스톤 검색 검증","due_date":"2027-01-05"})
        page.goto(base)
        page.get_by_role("button",name="검색",exact=True).click()
        modal=page.get_by_role("dialog")
        expect(page.locator(".version-switch")).to_have_count(0)
        assert page.locator(".app-shell").evaluate("el => el.inert")
        modal.locator("#search-type").select_option("comment")
        modal.locator("#project-search").fill("댓글 직접 이동")
        expect(modal.get_by_text("1개 결과",exact=False)).to_be_visible()
        modal.get_by_role("button",name="항목 열기",exact=True).click()
        expect(modal.get_by_text("댓글 직접 이동 검증",exact=True)).to_be_visible()
        expect(page.locator("#comment-"+comment["id"])).to_be_focused()
        modal.get_by_role("button",name="닫기").click()
        page.get_by_role("button",name="검색",exact=True).click()
        modal.locator("#search-type").select_option("milestone")
        modal.locator("#project-search").fill("마일스톤 검색")
        modal.locator("input[name=from]").fill("2027-01-01")
        modal.locator("input[name=to]").fill("2027-01-31")
        modal.get_by_role("button",name="검색",exact=True).click()
        expect(modal.get_by_text("1개 결과",exact=False)).to_be_visible()
        modal.get_by_role("button",name="항목 열기",exact=True).click()
        expect(page.locator("#milestone-"+milestone["id"])).to_be_focused()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def verify_legacy_notifications(browser, base):
    with browser.new_context(viewport={"width":390,"height":900}) as context:
        page=context.new_page()
        created=create_project(page,base,"알림 회귀")
        root=base+"/api/projects/"+created["projectId"]
        member=page.request.get(base+"/api/me").json()
        task=post(page,root+"/tasks",{"title":"알림 과제"})
        post(page,root+"/roles",{"task_id":task["id"],"member_id":member["id"]})
        page.goto(base)
        page.get_by_role("button",name="알림 · 미확인",exact=False).click()
        modal=page.get_by_role("dialog")
        expect(modal.get_by_text("새 담당 역할: 알림 과제",exact=False)).to_be_visible()
        modal.get_by_role("button",name="알림 설정",exact=True).click()
        modal.get_by_label("담당 역할").uncheck()
        modal.get_by_role("button",name="설정 저장").click()
        expect(modal.get_by_label("담당 역할")).not_to_be_checked()
        modal.get_by_role("button",name="알림으로 돌아가기").click()
        modal.locator("#notice-type").select_option("assignment")
        modal.locator("#notice-search").fill("알림 과제")
        modal.get_by_role("button",name="검색",exact=True).click()
        expect(modal.get_by_text("검색 결과 1개",exact=False)).to_be_visible()
        modal.get_by_role("button",name="읽음",exact=True).last.click()
        expect(modal.get_by_text("전체 미확인 0개",exact=False)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def verify_legacy_project_analysis(browser, base):
    with browser.new_context(viewport={"width":390,"height":900}) as context:
        page=context.new_page()
        created=create_project(page,base,"프로젝트 분석 회귀")
        root=base+"/api/projects/"+created["projectId"]
        member=page.request.get(base+"/api/me").json()
        task=post(page,root+"/tasks",{"title":"지연 분석 과제","due_date":"2000-01-01"})
        post(page,root+"/roles",{"task_id":task["id"],"member_id":member["id"],"estimate":2})
        page.goto(base)
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=progress]").click()
        section=page.locator("#project-analysis")
        toggle=section.get_by_role("button",name="프로젝트 분석 펼치기")
        expect(section.get_by_role("heading",name="프로젝트 분석",exact=True)).to_be_visible()
        expect(toggle).to_have_attribute("aria-expanded","false")
        expect(section.locator("#project-analysis-body")).to_be_hidden()
        toggle.click()
        expect(section.get_by_text("지연 분석 과제",exact=True)).to_be_visible()
        section.get_by_role("button",name="프로젝트 분석 접기").press("Enter")
        expect(section.locator("#project-analysis-body")).to_be_hidden()
        page.get_by_role("button",name="프로젝트 분석 보기",exact=True).click()
        expect(section.locator("#project-analysis-body")).to_be_visible()
        expect(section.get_by_role("button",name="프로젝트 분석 접기")).to_have_attribute("aria-expanded","true")
        page.goto(base)
        page.get_by_role("button",name="레이아웃 편집",exact=True).click()
        widget=page.locator('[data-widget-id="analysis"]')
        expect(widget).to_have_attribute("data-widget-hidden","true")
        widget.get_by_role("button",name="표시",exact=True).click()
        page.get_by_role("button",name="편집 완료",exact=True).click()
        widget.get_by_role("button",name="상세 분석 보기",exact=True).click()
        section=page.locator("#project-analysis")
        expect(section.get_by_role("heading",name="프로젝트 분석",exact=True)).to_be_visible()
        expect(section.get_by_text("지연 분석 과제",exact=True)).to_be_visible()
        expect(section.get_by_text("미완료 1개 · 2시간",exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        section.get_by_role("button",name="과제 열기",exact=True).click()
        expect(page.locator("#task-"+task["id"])).to_be_focused()


def verify_legacy_schedule_insights(browser, base):
    with browser.new_context(viewport={"width": 390, "height": 900}, is_mobile=True, has_touch=True) as context:
        page = context.new_page()
        created = create_project(page, base, "기존 일정 분석")
        root = base + "/api/projects/" + created["projectId"]
        date = "2099-11-25"
        post(page, root + "/schedules", {"kind": "date", "date": date, "start_min": 540, "end_min": 660, "status": "available", "title": "가능 검증", "preserve_weekly": True})
        post(page, root + "/schedules", {"kind": "date", "date": date, "start_min": 600, "end_min": 630, "status": "unavailable", "title": "막힌 시간 검증", "preserve_weekly": True})
        page.goto(base + "/#tab=mine")
        expect(page.locator("#mobile-day")).to_be_visible()
        page.locator("#mobile-day").fill(date)
        conflicts = page.locator(".schedule-conflicts")
        expect(conflicts).to_contain_text("1건")
        expect(conflicts).to_contain_text("10:00~10:30")
        expect(conflicts).to_contain_text("가능 검증")
        conflicts.get_by_role("button", name="수정").first.click()
        expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        page.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=team-overview]:visible").click()
        page.locator("button[data-team-section=team]").click()
        page.locator("#heat-date").fill(date)
        toolbar=page.locator(".calendar-date-toolbar")
        expect(page.locator("#heat-date")).to_have_value(date)
        expect(toolbar.locator(".calendar-range")).to_contain_text("2099.11.")
        toolbar.get_by_role("button",name="다음 주",exact=True).click()
        expect(page.locator("#heat-date")).to_have_value("2099-12-02")
        toolbar.get_by_role("button",name="이전 주",exact=True).click()
        expect(page.locator("#heat-date")).to_have_value(date)
        assert toolbar.evaluate("el => el.scrollWidth <= el.clientWidth+1")
        common = page.locator(".team-availability-insights")
        expect(common).to_contain_text("09:00~10:00")
        expect(common).to_contain_text("10:30~11:00")
        expect(common.locator(".availability-comparison progress")).to_have_attribute("value", "90")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        page.get_by_role("button", name="전체 해제", exact=True).click()
        expect(common).to_contain_text("팀원을 선택하면 공통 가능 시간이 표시됩니다.")
        expect(page.locator(".team-attendees input[type=checkbox]:checked")).to_have_count(0)
        expect(common.locator(".common-ranges")).to_have_count(0)


def verify_legacy_meeting_record(browser, base):
    with browser.new_context(viewport={"width": 390, "height": 900}, is_mobile=True, has_touch=True) as context:
        page = context.new_page()
        created = create_project(page, base, "회의 협업 검증")
        root = base + "/api/projects/" + created["projectId"]
        me = page.request.get(base + "/api/me").json()
        date = "2099-11-25"
        post(page, root + "/confirmations", {"start_date": date, "end_date": date})
        meeting = post(page, root + "/meetings", {"date": date, "start": "09:00", "end": "09:30", "from": 540, "to": 570, "duration": 30, "startDate": date, "endDate": date, "weekends": True, "selected": [me["id"]], "title": "회의록 검증"})
        page.goto(base + "/#tab=team&project=" + created["projectId"] + "&meeting=" + meeting["id"])
        card = page.locator("#meeting-" + meeting["id"])
        expect(card).to_be_visible()
        card.get_by_role("button", name="회의록 · 후속 과제").click()
        modal = page.get_by_role("dialog")
        expect(modal.locator("#modal-title")).to_be_focused()
        help_trigger=modal.locator(".meeting-record-info .help-tip-trigger")
        help_trigger.click()
        expect(help_trigger).to_have_attribute("aria-expanded","true")
        expect(modal.locator(".help-tip-text:visible")).to_have_count(1)
        page.keyboard.press("Escape")
        expect(modal).to_be_visible()
        expect(help_trigger).to_have_attribute("aria-expanded","false")
        expect(help_trigger).to_be_focused()
        modal.get_by_role("button", name="안건 및 결정", exact=True).click()
        expect(modal.locator("#meeting-agenda-section")).to_be_focused()
        modal.get_by_role("button", name="닫기").focus()
        page.keyboard.press("Shift+Tab")
        assert modal.evaluate("el => el.contains(document.activeElement)")
        page.keyboard.press("Tab")
        expect(modal.get_by_role("button", name="닫기")).to_be_focused()
        response = modal.locator("#meeting-response-form")
        response.locator("select[name=status]").select_option("accepted")
        response.get_by_role("button", name="응답 저장").click()
        expect(modal.locator("#meeting-response-section").get_by_text("참석 1", exact=True)).to_be_visible()
        modal.locator("textarea[name=minutes]").fill("검증 회의 내용")
        modal.locator("textarea[name=decisions]").fill("자료 보완")
        record_url=root+"/meetings/"+meeting["id"]+"/record"
        page.route(record_url,lambda route: route.fulfill(status=409,json={"error":"회의록 저장 검증 오류"}))
        modal.get_by_role("button", name="회의록 저장").click()
        expect(modal.locator("#toast")).to_contain_text("회의록 저장 검증 오류")
        expect(modal.locator("textarea[name=minutes]")).to_have_value("검증 회의 내용")
        modal.get_by_role("button",name="닫기",exact=True).focus()
        page.keyboard.press("Shift+Tab")
        expect(modal.locator("#toast-dismiss")).to_be_focused()
        page.keyboard.press("Enter")
        expect(modal.locator("#toast-dismiss")).to_have_count(0)
        expect(modal).to_be_visible()
        page.unroute(record_url)
        modal.get_by_role("button", name="회의록 저장").click()
        expect(modal.locator("#meeting-notes-form")).to_have_attribute("data-version", "1")
        modal.get_by_text("새 후속 과제 만들기", exact=True).click()
        modal.locator("#meeting-create-task-form input[name=title]").fill("회의 후속 검증 과제")
        modal.get_by_role("button", name="과제 생성 및 연결").click()
        followup = modal.locator("#meeting-followup-section")
        expect(followup.get_by_text("회의 후속 검증 과제", exact=True)).to_be_visible()
        modal.get_by_text("새 안건 등록", exact=True).click()
        agenda = modal.locator("#meeting-agenda-create")
        agenda.locator("input[name=title]").fill("결정 추적 검증")
        agenda.locator("select[name=status]").select_option("decided")
        agenda.locator("textarea[name=decision]").fill("자료 확인")
        agenda.locator("select[name=task_id]").select_option(label="회의 후속 검증 과제")
        agenda.get_by_role("button", name="안건 추가").click()
        expect(modal.locator("#meeting-agenda-section").get_by_text("결정 추적 검증", exact=True)).to_be_visible()
        expect(modal.locator("#meeting-agenda-section .record-text").get_by_text("자료 확인", exact=True)).to_be_visible()
        expect(modal.locator("textarea[name=minutes]")).to_have_value("검증 회의 내용")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        followup.get_by_role("button", name="과제 보기", exact=True).click()
        expect(page.locator(".task-title").get_by_text("회의 후속 검증 과제", exact=True)).to_be_visible()


def verify_firefox_workspace():
    with sync_playwright() as playwright, test_server() as base:
        with playwright.firefox.launch() as browser, browser.new_context(
            viewport={"width": 320, "height": 568}
        ) as context:
            page = context.new_page()
            project = create_project(page, base, "Firefox QA")
            with browser.new_context() as guest_context:
                guest = guest_context.new_page()
                post(guest, base + "/api/join", {"code": project["inviteCode"], "nickname": "준"})
            page.goto(base+"/#tab=mine")
            help_trigger=page.locator(".calendar-panel-header .help-tip-trigger")
            expect(help_trigger).to_be_visible()
            help_panel=page.locator("#"+help_trigger.get_attribute("aria-controls"))
            help_trigger.focus()
            page.keyboard.press("Enter")
            expect(help_panel).to_be_visible()
            expect(help_trigger).to_have_attribute("aria-expanded","true")
            page.keyboard.press("Escape")
            expect(help_panel).to_be_hidden()
            expect(help_trigger).to_be_focused()
            # Force the non-popover path in the same engine, then verify that
            # the panel is visible outside the clipped calendar and dismissible.
            page.evaluate("Object.defineProperty(HTMLElement.prototype,'showPopover',{value:undefined,configurable:true})")
            help_trigger.click()
            expect(help_panel).to_be_visible()
            assert help_panel.evaluate("""el=>{
                const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
                return r.left>=0&&r.right<=innerWidth+1&&el.contains(hit);
            }"""),"Firefox fixed help fallback"
            page.keyboard.press("Escape")
            expect(help_panel).to_be_hidden()
            url = base + "/synthesis/ui/workspace.html"
            for key in ("schedule", "tasks", "meetings"):
                page.goto(url + "#" + key)
                expect(page.locator("#page-body")).not_to_have_text("프로젝트 데이터 불러오는 중")
                page.get_by_role("link", name="본문 바로가기").focus()
                page.keyboard.press("Enter")
                expect(page).to_have_url(url + "#" + key)
                expect(page.locator("#content")).to_be_focused()
            table = page.get_by_role("region", name="주간 팀 가용 시간표")
            expect(table.locator("tr")).to_have_count(49)
            for nickname in ("방장", "준"):
                group = page.get_by_role("group", name=nickname, exact=True)
                expect(group.get_by_role("checkbox", name=nickname + " 필수 참석")).to_be_visible()
            for direction in ("ltr", "rtl"):
                page.evaluate("(direction) => document.documentElement.dir = direction", direction)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
                assert table.evaluate("el => el.getBoundingClientRect().width <= innerWidth")
            page.get_by_role("button", name="다크 모드").click()
            contrast = page.locator(".tt-topbar").evaluate("""bar => {
                function luminance(color) {
                    const rgb = color.match(/[0-9.]+/g).slice(0, 3).map(n => Number(n) / 255);
                    const [r,g,b] = rgb.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
                    return .2126 * r + .7152 * g + .0722 * b;
                }
                const background = luminance(getComputedStyle(bar).backgroundColor);
                return [...bar.querySelectorAll("a")].map(link => {
                    const foreground = luminance(getComputedStyle(link).color);
                    return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
                });
            }""")
            assert len(contrast) == 4 and min(contrast) >= 4.5, contrast
    print("Firefox 320px: help and forced fallback, heatmap overflow, skip navigation, attendee names, and dark link contrast passed.")


def verify_my_task_reassignment(browser, base, width):
    with browser.new_context(viewport={"width": width, "height": 900}) as owner, \
         browser.new_context(viewport={"width": width, "height": 900}) as guest:
        page, other = owner.new_page(), guest.new_page()
        project = create_project(page, base, "대표 담당자 검증")
        post(other, f"{base}/api/join", {"code": project["inviteCode"], "nickname": "조원"})
        owner_id = page.request.get(f"{base}/api/me").json()["id"]
        guest_id = other.request.get(f"{base}/api/me").json()["id"]
        root = f"{base}/api/projects/{project['projectId']}"
        task_id = post(page, root + "/tasks", {
            "title": "대표 과제 검증", "lead_id": owner_id, "priority": "high",
        })["id"]
        url = base + "/#tab=team&section=tasks&view=mine"
        page.goto(url)
        other.goto(url)
        expect(page.locator("#my-tasks-heading")).to_be_visible()
        expect(other.locator("#my-tasks-heading")).to_be_visible()
        lead = page.locator("#my-lead-" + task_id)
        expect(lead).to_be_visible()
        expect(lead.locator(".role-status")).to_have_count(0)
        expect(other.locator(".my-task-item")).to_have_count(0)

        # Change the actual representative in the existing edit form.
        lead.get_by_role("button", name="대표 과제 검증 과제 상세").click()
        page.get_by_role("button", name="과제 편집").click()
        form = page.locator("#task-form")
        form.locator("select[name=lead_id]").select_option(guest_id)
        form.get_by_role("button", name="저장", exact=True).click()
        expect(form).to_have_count(0)
        expect(lead).to_have_count(0)
        other.reload()
        expect(other.locator("#my-lead-" + task_id)).to_be_visible()

        # Dashboard and task list use the same personal assignment count.
        other.locator("nav[aria-label='프로젝트 메뉴']:visible button[data-tab=dashboard]:visible").click()
        expect(other.locator('[data-widget-id="roles"] .stat')).to_have_text("1")
        expect(other.locator('[data-widget-id="urgent-own"]')).to_contain_text("대표 과제 검증")
        role_id = post(page, root + "/roles", {
            "task_id": task_id, "member_id": guest_id, "description": "수행 역할 검증",
        })["id"]
        other.reload()
        expect(other.locator('[data-widget-id="roles"] .stat')).to_have_text("1")
        other.locator('[data-widget-id="roles"]').get_by_role("button", name="내 할 일 보기").click()
        expect(other.locator(".my-task-item")).to_have_count(1)
        role = other.locator("#my-role-" + role_id)
        expect(role).to_contain_text("대표 담당")
        expect(role.locator(".role-status")).to_be_visible()
    print(f"Chromium {width}px: representative reassignment, role deduplication and dashboard passed.")


def main():
    with sync_playwright() as playwright:
        with playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH")) as browser:
            with test_server() as base:
                for width in (390, 1440):
                    verify_browser(browser, base, width)
            with test_server() as base:
                verify_auth_narrow(browser, base)
            with test_server() as base:
                for width in (390,1440):
                    verify_my_task_reassignment(browser,base,width)
            with test_server() as base:
                for width in (320,1440):
                    verify_transient_controls(browser,base,width)

            with test_server() as base:
                verify_preview_direct_access(browser, base)
            with test_server() as base:
                for width in (320, 390, 1440):
                    verify_themes(browser, base, width)
            with test_server() as base:
                verify_legacy_workflow(browser, base)
            with test_server() as base:
                verify_legacy_search(browser, base)
            with test_server() as base:
                verify_legacy_notifications(browser, base)
            with test_server() as base:
                verify_legacy_project_analysis(browser, base)
            with test_server() as base:
                verify_legacy_schedule_insights(browser, base)
            with test_server() as base:
                verify_legacy_meeting_record(browser, base)
            with test_server() as base:
                for width in (390, 1440):
                    verify_workspace(browser, base, width)
            with test_server() as base:
                verify_workspace_qa(browser, base)
            with test_server() as base:
                verify_workspace_remaining_qa(browser, base)
                verify_schedule_response_loss(browser, base)
            # Isolate the layout fixture from the functional suite's demo-start quota.
            # The real rate limiter stays enabled for both disposable servers.
            with test_server() as base:
                for width in (320, 360, 390, 430, 768, 1024, 1280, 1440, 1920):
                    verify_layout(browser, base, width)


if __name__ == "__main__":
    if "--firefox-qa" in sys.argv:
        verify_firefox_workspace()
    else:
        main()
