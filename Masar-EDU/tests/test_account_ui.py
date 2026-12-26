"""Isolated Chromium smoke tests. No live account or network required."""
from pathlib import Path
from urllib.parse import urlparse, urlencode
from playwright.sync_api import sync_playwright, expect
import os
import argparse
import json

dist = Path(__file__).resolve().parents[1] / 'dist'
origin = 'http://127.0.0.1:5500'
account = origin + '/account/'
user = dict(id='00000000-0000-4000-8000-000000000001', email='test@example.invalid')
profile = dict(userId=user['id'], displayName='', locale='ar', role='student',
               createdAt='2026-12-21T00:00:00.000Z', updatedAt='2026-12-21T00:00:00.000Z')
details = dict(userId=user['id'], university=None, major=None, academicYear=None,
               bio=None, programmingLevel=None, preferredLanguages=[], learningGoal=None,
               weeklyGoalMinutes=None, learningFormat=None,
               createdAt=profile['createdAt'], updatedAt=profile['updatedAt'])
held_routes = []
state = dict(detailsOffline=False, academicSaveOffline=False, academicSaves=0,
             switchOnDetails=False, holdAcademic=False, lastAcademicPatch=None, status='guest', language='ar', offline=False, saveOffline=False, saves=0,
             startMode='invalid', starts=0, logoutRevocation='confirmed', logoutOffline=False)
mock_authorize = 'https://abcdefghijklmnopqrst.supabase.co/auth/v1/authorize?' + urlencode({
    'provider':'google', 'redirect_to':origin + '/api/v1/auth/callback'
})


def respond(route):
    req = route.request
    parsed = urlparse(req.url)
    path = parsed.path
    if req.url == mock_authorize:
        return route.fulfill(content_type='text/html', body='<title>Simulated provider</title><p>Simulated provider</p>')
    if parsed.hostname != '127.0.0.1':
        return route.abort()
    if path == '/account/':
        html = (dist / 'account/index.html').read_text(encoding='utf8')
        return route.fulfill(content_type='text/html; charset=utf-8', body=html.replace('lang="ar"', 'lang="'+state['language']+'"', 1))
    if path in ['/styles.css', '/learning.css', '/account.css', '/backend-health.css', '/app.js', '/auth-client.js', '/account-ui.js', '/learning-sync-engine.js', '/learning-progress-adapter.js', '/learning-sync-ui.js']:
        return route.fulfill(path=dist / path[1:])
    if path == '/language.js':
        return route.fulfill(content_type='application/javascript', body='var masarLanguage=document.documentElement.lang;function ui(a,b){return a;}')
    if not path.startswith('/api/v1/auth/'):
        return route.fulfill(status=204)
    if req.method != 'GET':
        assert req.headers['x-masar-auth'] == '1'
        assert req.headers['content-type'] == 'application/json'
    if path.endswith('/session'):
        if state['status'] == 'offline':
            return route.fulfill(status=503, json={})
        payload = dict(status=state['status'])
        if state['status'] == 'authenticated':
            payload['user'] = user
        return route.fulfill(json=payload)
    if path.endswith('/google/start'):
        state['starts'] += 1
        if state['startMode'] == 'rateLimit':
            return route.fulfill(status=429, json={})
        return route.fulfill(json={'authorizationUrl':mock_authorize if state['startMode'] == 'valid' else 'https://example.invalid/'})
    if path.endswith('/logout'):
        if state['logoutOffline']:
            return route.fulfill(status=503, json={})
        state['status'] = 'guest'
        return route.fulfill(json=dict(status='guest', revocation=state['logoutRevocation']))
    if path.endswith('/profile/details'):
        if state['detailsOffline']:
            return route.fulfill(status=503, json={})
        if req.method == 'PATCH':
            if state['academicSaveOffline']:
                return route.fulfill(status=503, json={})
            patch = req.post_data_json
            assert set(patch) <= set(details) - {'userId','createdAt','updatedAt'}
            if state['holdAcademic']:
                held_routes.append(route)
                return
            state['academicSaves'] += 1
            state['lastAcademicPatch'] = patch
            details.update(patch)
        if state['switchOnDetails']:
            state['status'] = 'guest'
            state['switchOnDetails'] = False
        return route.fulfill(json={'details':details})
    if path.endswith('/profile'):
        if state['offline']:
            return route.fulfill(status=503, json={})
        if req.method == 'PATCH':
            if state['saveOffline']:
                return route.fulfill(status=503, json={})
            assert set(req.post_data_json) == {'displayName','locale'}
            state['saves'] += 1
            profile.update(req.post_data_json)
        return route.fulfill(json={'profile':profile})
    route.abort()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', choices=['authenticated','guest','disabled','offline'])
    parser.add_argument('--english', action='store_true')
    parser.add_argument('--mobile', action='store_true')
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), headless=not args.preview)
        if args.preview:
            state.update(status=args.preview, language='en' if args.english else 'ar')
            profile.update(displayName='Masar Student' if args.english else 'طالب مسار', locale=state['language'])
            size = dict(width=375,height=812) if args.mobile else dict(width=1280,height=800)
            preview = browser.new_page(viewport=size, service_workers='block')
            preview.route('**/*', respond)
            preview.goto(account)
            preview.evaluate("document.title = '[DEMO] ' + document.title")
            print('Local demo only. No Google or database connection. Close the window to exit.')
            try:
                preview.wait_for_event('close', timeout=0)
            finally:
                browser.close()
            raise SystemExit(0)
        page = browser.new_page(viewport=dict(width=375,height=812), accept_downloads=True, service_workers='block')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*',respond)
        page.goto(account+'?auth=success')
        badge = page.locator('.student-state')
        expect(badge).to_have_attribute('data-state','guest')
        expect(page).to_have_url(account)
        expect(page.locator('.student-message')).to_contain_text('لم نتمكن من تأكيد')
        page.locator('#student-account button').click()
        expect(page.locator('.student-message')).to_contain_text('تعذّر')
        expect(page).to_have_url(account)
        expect(page.locator('#student-account button')).to_be_enabled()

        state['startMode'] = 'rateLimit'
        page.locator('#student-account button').click()
        expect(page.locator('.student-message')).to_contain_text('طلبات كثيرة')
        expect(page.locator('#student-account button')).to_be_enabled()
        state['startMode'] = 'valid'
        before = state['starts']
        # Dispatch two clicks in a single JS turn; the second must not issue
        # another OAuth attempt. The destination is intercepted locally.
        page.locator('#student-account button').evaluate('(button) => { button.click(); button.click(); }')
        expect(page).to_have_title('Simulated provider')
        assert state['starts'] == before + 1
        state['startMode'] = 'invalid'
        page.goto(account+'?auth=error')
        expect(badge).to_have_attribute('data-state','guest')
        expect(page.locator('.student-message')).to_contain_text('لم يكتمل تسجيل الدخول')
        expect(page).to_have_url(account)
        page.goto(account+'?auth=success&auth=error')
        expect(badge).to_have_attribute('data-state','guest')
        expect(page.locator('.student-message')).to_be_hidden()
        expect(page).to_have_url(account)

        # The callback is retained only in memory when session verification
        # temporarily fails, and success requires an authenticated response.
        state['status'] = 'offline'
        page.goto(account+'?auth=success')
        expect(badge).to_have_attribute('data-state','unavailable')
        state['status'] = 'authenticated'
        page.locator('#student-account button').click()
        expect(page.locator('#student-name')).to_be_visible()
        expect(page.locator('.student-message')).to_contain_text('تم التحقق من جلسة تسجيل الدخول')
        expect(page.locator('.student-message')).to_have_attribute('data-tone','success')
        expect(page).to_have_url(account)

        for mode in ['offline','disabled','authenticated']:
            state['status'] = mode
            page.reload()
            expect(badge).to_have_attribute('data-state','unavailable' if mode == 'offline' else mode)
            if mode == 'disabled':
                expect(page.locator('#student-account a[href="/courses/"]')).to_be_visible()
            if mode == 'offline':
                expect(page.locator('#student-account button')).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        panel = page.locator('#student-account')
        expect(panel).to_contain_text(user['email'])
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        name = panel.locator('#student-name')
        locale = panel.locator('#student-locale')
        save = panel.locator('.student-save')
        reset = panel.locator('.student-reset')
        title = panel.locator('.student-identity-title')
        expect(panel.locator('.student-profile')).to_be_visible()
        expect(panel.locator('.student-local')).to_contain_text('لا تتم مزامنته')
        expect(save).to_be_disabled()
        expect(reset).to_be_disabled()
        name.fill('x' * 81)
        expect(name).to_have_attribute('aria-invalid', 'true')
        expect(save).to_be_disabled()
        expect(reset).to_be_enabled()
        reset.click()
        expect(name).to_have_value('')
        expect(name).to_have_attribute('aria-invalid', 'false')
        expect(save).to_be_disabled()
        name.fill('  <b>طالب</b>  ')
        locale.select_option('en')
        expect(panel.locator('.student-change-state')).to_have_attribute('data-dirty', 'true')
        expect(save).to_be_enabled()
        expect(panel.locator('.student-count-value')).to_have_attribute('dir', 'ltr')
        expect(panel.locator('.student-count-value')).to_have_text('11 / 80')
        assert state['saves'] == 0

        state['saveOffline'] = True
        save.click()
        expect(panel.locator('.student-message')).to_have_attribute('data-tone', 'error')
        expect(name).to_have_value('  <b>طالب</b>  ')
        expect(save).to_be_enabled()
        assert state['saves'] == 0
        state['saveOffline'] = False

        save.click()
        expect(title).to_have_text('<b>طالب</b>')
        expect(name).to_have_value('<b>طالب</b>')
        expect(panel.locator('.student-message')).to_have_attribute('data-tone', 'success')
        expect(save).to_be_disabled()
        expect(reset).to_be_disabled()
        assert title.locator('b').count() == 0 and state['saves'] == 1

        # A browser restoration revalidates the session without erasing a
        # server-confirmed save notice for the same identity.
        with page.expect_response(lambda r: r.url.endswith('/api/v1/auth/profile') and r.request.method == 'GET'):
            page.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))")
        expect(panel).to_have_attribute('aria-busy', 'false')
        expect(panel.locator('.student-message')).to_have_attribute('data-tone', 'success')
        expect(name).to_have_value('<b>طالب</b>')

        name.fill('غير محفوظ')
        reset.click()
        expect(name).to_have_value('<b>طالب</b>')
        expect(save).to_be_disabled()
        assert state['saves'] == 1
        # Academic fields are optional, separately saved and never persisted as browser drafts.
        university = panel.locator('#student-university')
        year = panel.locator('#student-academicYear')
        hours = panel.locator('#student-goalHours')
        minutes = panel.locator('#student-goalMinutes')
        academic_save = panel.locator('.student-academic-save')
        academic_reset = panel.locator('.student-academic-reset')
        academic_feedback = panel.locator('.student-academic-feedback')
        meter = panel.locator('progress.student-completion')
        downloads = []
        page.on('download', lambda item: downloads.append(item))
        expect(university).to_have_value('')
        expect(meter).to_have_js_property('value', 1)
        expect(academic_save).to_be_disabled()
        expect(academic_reset).to_be_disabled()
        assert not downloads
        university.fill('x' * 121)
        expect(university).to_have_attribute('aria-invalid','true')
        expect(academic_save).to_be_disabled()
        academic_reset.click()
        year.fill('11')
        expect(year).to_have_attribute('aria-invalid','true')
        academic_reset.click()
        hours.fill('168')
        minutes.fill('1')
        expect(minutes).to_have_attribute('aria-invalid','true')
        academic_reset.click()
        university.fill('  جامعة مسار  ')
        year.fill('2')
        hours.fill('0')
        panel.locator('#student-language-java').check()
        panel.locator('#student-language-python').check()
        panel.locator('#student-programmingLevel').select_option('beginner')
        name.fill('مسودة مستقلة')
        state['academicSaveOffline'] = True
        academic_save.click()
        expect(academic_feedback).to_have_attribute('data-tone','error')
        expect(university).to_have_value('  جامعة مسار  ')
        expect(name).to_have_value('مسودة مستقلة')
        expect(academic_save).to_be_enabled()
        assert state['academicSaves'] == 0
        state['academicSaveOffline'] = False
        academic_save.click()
        expect(academic_feedback).to_have_attribute('data-tone','success')
        expect(university).to_have_value('جامعة مسار')
        expect(meter).to_have_js_property('value', 6)
        assert details['weeklyGoalMinutes'] == 0
        assert details['preferredLanguages'] == ['java','python']
        assert set(state['lastAcademicPatch']) == {'university','academicYear','weeklyGoalMinutes','preferredLanguages','programmingLevel'}
        expect(name).to_have_value('مسودة مستقلة')
        expect(save).to_be_enabled()
        reset.click()
        expect(academic_feedback).to_have_attribute('data-tone','success')
        assert state['saves'] == 1
        hours.fill('')
        minutes.fill('')
        university.fill('')
        panel.locator('#student-language-java').uncheck()
        panel.locator('#student-language-python').uncheck()
        academic_save.click()
        expect(academic_save).to_be_disabled()
        expect(meter).to_have_js_property('value', 3)
        assert details['weeklyGoalMinutes'] is None and details['university'] is None
        assert details['preferredLanguages'] == []
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        # Export requires a click and uses the account-only transport contract.
        export = panel.locator('.student-export')
        with page.expect_download() as download_info:
            export.click()
        download = download_info.value
        assert download.suggested_filename == 'masar-student-account.json'
        exported = json.loads(download.path().read_text(encoding='utf8'))
        assert set(exported) == {'format','exportedAt','identity','profile','details'}
        assert exported['identity'] == user and exported['details'] == details
        assert exported['profile'] == profile
        assert len(downloads) == 1
        state['detailsOffline'] = True
        export.click()
        expect(panel.locator('.student-export-feedback')).to_contain_text('تعذّر')
        assert len(downloads) == 1
        state['detailsOffline'] = False
        state['switchOnDetails'] = True
        export.click()
        expect(panel.locator('.student-export-feedback')).to_contain_text('تعذّر')
        assert len(downloads) == 1
        state['status'] = 'authenticated'
        assert page.evaluate("!Object.values(localStorage).some(v => v.includes('test@example.invalid') || v.includes('جامعة مسار'))")
        state.update(language='en',offline=True)
        page.reload()
        expect(panel).to_have_attribute('dir','ltr')
        expect(panel.get_by_text('Retry profile')).to_be_visible()
        state['offline'] = False
        panel.get_by_text('Retry profile').click()
        expect(panel.locator('#student-name')).to_have_value('<b>طالب</b>')
        expect(panel.locator('#student-locale')).to_have_value('en')
        state['logoutOffline'] = True
        panel.get_by_text('Sign out',exact=True).click()
        expect(panel.locator('.student-message')).to_have_attribute('data-tone','warning')
        expect(panel.locator('#student-name')).to_be_visible()
        expect(badge).to_have_attribute('data-state','authenticated')
        state['logoutOffline'] = False
        state['logoutRevocation'] = 'unconfirmed'
        panel.get_by_text('Sign out',exact=True).click()
        expect(badge).to_have_attribute('data-state','guest')
        expect(panel).not_to_contain_text(user['email'])
        expect(panel.locator('.student-message')).to_have_attribute('data-tone','warning')
        state['logoutRevocation'] = 'confirmed'
        page.set_viewport_size(dict(width=1280, height=800))
        state.update(status='authenticated', language='en')
        page.reload()
        expect(panel.locator('#student-name')).to_be_visible()
        expect(panel.locator('a[href="/progress/"]')).to_be_visible()
        expect(panel.locator('.student-save')).to_be_disabled()
        expect(panel.locator('.student-reset')).to_be_disabled()
        expect(panel.locator('.student-local')).to_contain_text('not synced')
        expect(panel.locator('.student-connection')).to_have_attribute('data-state','authenticated')
        panel.locator('#student-name').fill('New display name')
        expect(panel.locator('.student-save')).to_be_enabled()
        panel.locator('.student-reset').click()
        expect(panel.locator('#student-name')).to_have_value('<b>طالب</b>')
        assert state['saves'] == 1
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        expect(panel.locator('#student-university')).to_be_visible()
        state['holdAcademic'] = True
        panel.locator('#student-university').fill('Pending response')
        with page.expect_request(lambda r: r.url.endswith('/profile/details') and r.method == 'PATCH'):
            panel.locator('.student-academic-save').click()
        expect(panel.locator('.student-academic-save')).to_be_disabled()
        panel.get_by_text('Sign out',exact=True).click()
        expect(badge).to_have_attribute('data-state','guest')
        assert held_routes
        held_routes.pop().fulfill(json={'details':dict(details,university='Pending response')})
        expect(panel.locator('#student-university')).to_have_count(0)
        expect(panel).not_to_contain_text('Pending response')
        expect(panel.locator('.student-message')).to_have_attribute('data-tone','success')
        expect(panel).not_to_contain_text(user['email'])
        assert not errors, errors
        browser.close()
        print('PASS: isolated account UI — verified callback, OAuth retry and duplicate guard, draft, RTL count, preserved feedback, uncertain logout, mobile and desktop; academic validation, independent saves, zero/null, export and stale response')
