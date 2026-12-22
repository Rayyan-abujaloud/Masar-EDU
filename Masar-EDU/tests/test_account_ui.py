"""Isolated Chromium smoke tests. No live account or network required."""
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
import os
import argparse

dist = Path(__file__).resolve().parents[1] / 'dist'
origin = 'http://127.0.0.1:5500'
account = origin + '/account/'
user = dict(id='00000000-0000-4000-8000-000000000001', email='test@example.invalid')
profile = dict(userId=user['id'], displayName='', locale='ar', role='student')
state = dict(status='guest', language='ar', offline=False, saves=0)


def respond(route):
    req = route.request
    path = urlparse(req.url).path
    if path == '/account/':
        html = (dist / 'account/index.html').read_text(encoding='utf8')
        return route.fulfill(content_type='text/html; charset=utf-8', body=html.replace('lang="ar"', 'lang="'+state['language']+'"', 1))
    if path in ['/styles.css', '/learning.css', '/backend-health.css', '/app.js']:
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
        return route.fulfill(json={'authorizationUrl':'https://example.invalid/'})
    if path.endswith('/logout'):
        state['status'] = 'guest'
        return route.fulfill(json=dict(status='guest', revocation='confirmed'))
    if path.endswith('/profile'):
        if state['offline']:
            return route.fulfill(status=503, json={})
        if req.method == 'PATCH':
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
            profile.update(displayName='Mahmoud' if args.english else 'محمود', locale=state['language'])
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
        page = browser.new_page(viewport=dict(width=375,height=812))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*',respond)
        page.goto(account+'?auth=success')
        badge = page.locator('.student-state')
        expect(badge).to_have_attribute('data-state','guest')
        expect(page).to_have_url(account)
        page.locator('#student-account button').click()
        expect(page.locator('.student-message')).to_contain_text('تعذّر')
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
        panel.locator('input').fill('  <b>طالب</b>  ')
        panel.locator('select').select_option('en')
        panel.locator('form button').click()
        expect(panel.locator('h2')).to_have_text('<b>طالب</b>')
        assert panel.locator('h2 b').count() == 0 and state['saves'] == 1
        state.update(language='en',offline=True)
        page.reload()
        expect(panel).to_have_attribute('dir','ltr')
        expect(panel.get_by_text('Retry profile')).to_be_visible()
        state['offline'] = False
        panel.get_by_text('Retry profile').click()
        expect(panel.locator('input')).to_have_value('<b>طالب</b>')
        expect(panel.locator('select')).to_have_value('en')
        panel.get_by_text('Sign out',exact=True).click()
        expect(badge).to_have_attribute('data-state','guest')
        expect(panel).not_to_contain_text(user['email'])
        page.set_viewport_size(dict(width=1280, height=800))
        state.update(status='authenticated', language='en')
        page.reload()
        expect(panel.locator('input')).to_be_visible()
        expect(panel.locator('a[href="/progress/"]')).to_be_visible()
        expect(panel.locator('form button')).to_be_enabled()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        browser.close()
        print('PASS: isolated account UI')
