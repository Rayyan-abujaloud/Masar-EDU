"""End-to-end browser fixture for scoped chapter/lab sync. No Google/Supabase."""
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect, TimeoutError as PlaywrightTimeoutError

dist = Path(__file__).resolve().parents[1] / 'dist'
origin = 'http://127.0.0.1:5500'
A = '11111111-1111-4111-8111-111111111111'
B = '22222222-2222-4222-8222-222222222222'
date = '2026-12-21T00:00:00.000Z'
state = {'user': None, 'sessionOffline': False, 'progressOffline': False, 'reads': 0, 'patches': []}
rows = {}
errors = []


def row(uid):
    return rows.setdefault(uid, {'revision': 0, 'completedChapters': [], 'passedLabs': []})


def respond(route):
    request = route.request
    url = urlparse(request.url)
    if url.hostname != '127.0.0.1':
        return route.abort()
    path = url.path
    if path.startswith('/api/v1/auth/'):
        uid = state['user']
        if path.endswith('/session'):
            if state['sessionOffline']:
                return route.fulfill(status=503, json={})
            return route.fulfill(json={'status': 'authenticated', 'user': {'id': uid, 'email': 'fixture@example.invalid'}} if uid else {'status': 'guest'})
        if path.endswith('/logout'):
            state['user'] = None
            return route.fulfill(json={'status': 'guest', 'revocation': 'confirmed'})
        if not uid:
            return route.fulfill(status=401, json={})
        if path.endswith('/profile/details'):
            return route.fulfill(json={'details': {'userId': uid, 'university': None, 'major': None,
                'academicYear': None, 'bio': None, 'programmingLevel': None, 'preferredLanguages': [],
                'learningGoal': None, 'weeklyGoalMinutes': None, 'learningFormat': None,
                'createdAt': date, 'updatedAt': date}})
        if path.endswith('/profile'):
            return route.fulfill(json={'profile': {'userId': uid, 'displayName': 'Fixture Student',
                'locale': 'en', 'role': 'student', 'createdAt': date, 'updatedAt': date}})
        if path.endswith('/learning/progress'):
            if state['progressOffline']:
                return route.fulfill(status=503, json={})
            assert request.headers.get('x-masar-expected-user') == uid
            assert not url.query
            r = row(uid)
            if request.method == 'GET':
                state['reads'] += 1
            else:
                assert request.method == 'PATCH'
                assert request.headers['x-masar-auth'] == '1'
                patch = request.post_data_json
                assert set(patch) == {'baseRevision', 'changes'}
                state['patches'].append((uid, patch))
                if patch['baseRevision'] != r['revision']:
                    return route.fulfill(status=409, json={})
                changed = False
                for change in patch['changes']:
                    assert set(change) == {'kind', 'number', 'completed'}
                    key = 'completedChapters' if change['kind'] == 'chapter' else 'passedLabs'
                    before = set(r[key])
                    after = before | {change['number']} if change['completed'] else before - {change['number']}
                    changed |= before != after
                    r[key] = sorted(after)
                if changed:
                    r['revision'] += 1
            return route.fulfill(json={'version': 1, 'userId': uid, **r})
    if path.startswith('/api/') or path.startswith('/health/'):
        return route.fulfill(status=503, json={'error': {'code': 'UNAVAILABLE'}})
    target = (dist / path.lstrip('/')).resolve()
    if target.is_dir():
        target = target / 'index.html'
    if not target.is_relative_to(dist) or not target.is_file():
        return route.fulfill(status=404, body='')
    return route.fulfill(path=target)


with sync_playwright() as pw:
    path = os.environ.get('CHROMIUM_PATH')
    if not path and not Path(pw.chromium.executable_path).exists() and Path('/usr/bin/chromium').exists():
        path = '/usr/bin/chromium'
    browser = pw.chromium.launch(executable_path=path or pw.chromium.executable_path, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 1360, 'height': 920}, service_workers='block')
    context.route('**/*', respond)
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    def go(page, path, lang='en'):
        page.goto(origin + path + '?lang=' + lang)
        page.wait_for_function("window.MasarProgress && MasarProgress.status().mode !== 'checking'")
    def await_view(page, status):
        try:
            page.wait_for_function("(expected)=>MasarProgress.status().status===expected", arg=status)
        except PlaywrightTimeoutError as error:
            view = page.evaluate("""() => {
                const {status,mode,enabled,pendingCount,paused} = MasarProgress.status();
                return {status,mode,enabled,pendingCount,paused};
            }""")
            raise AssertionError(f"Expected {status} at {urlparse(page.url).path}; view={view}") from error
    def sync_card(page):
        return page.locator('#student-learning-sync')

    # Device progress is independent of the cloud account.
    go(page, '/chapters/1/')
    page.evaluate("""() => {
      localStorage.setItem('java-campus-v1',JSON.stringify({done:[1,3],score:7,last:null,started:true}));
      localStorage.setItem('masar-java-lab-2','passed');
      localStorage.setItem('masar-notebook-v1','PRIVATE_LOCAL_FIXTURE');
    }""")
    go(page, '/chapters/1/')
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'true')
    page.locator('[data-mark]').click()
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'false')
    page.locator('[data-mark]').click()
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'true')
    assert state['reads'] == 0 and not state['patches']

    # Explicit opt-in: no legacy upload; account starts from GET.
    state['user'] = A
    go(page, '/account/')
    expect(sync_card(page).get_by_role('button', name='Enable chapter and lab sync')).to_be_visible()
    assert state['reads'] == 0
    sync_card(page).get_by_role('button', name='Enable chapter and lab sync').click()
    await_view(page, 'synced')
    assert row(A)['completedChapters'] == [] and not state['patches']
    assert page.evaluate('MasarProgress.read().done') == []

    # Selectively copy one of two chapters and one lab. Never send raw storage.
    sync_card(page).get_by_role('button', name='Copy device progress').click()
    sync_card(page).get_by_label('Chapter 1', exact=True).check()
    sync_card(page).get_by_label('Lab 2', exact=True).check()
    sync_card(page).get_by_role('button', name='Confirm selected copy').click()
    expect(sync_card(page)).to_contain_text('Selected progress confirmed in your account.')
    assert row(A)['completedChapters'] == [1] and row(A)['passedLabs'] == [2]
    assert sorted(page.evaluate("JSON.parse(localStorage.getItem('java-campus-v1')).done")) == [1,3]
    assert 'PRIVATE_LOCAL_FIXTURE' not in json.dumps(state['patches'])

    # Account-scoped mark/unmark and actual Java worker grade.
    go(page, '/chapters/1/')
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'true')
    await_view(page, 'synced')
    page.locator('[data-mark]').click()
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'false')
    await_view(page, 'synced')
    assert row(A)['completedChapters'] == []
    go(page, '/labs/1/')
    await_view(page, 'synced')
    page.locator('#java-source').fill('public class Main { public static void main(String[] args) { System.out.println("Welcome to Masar EDU!"); System.out.println("Java Lab 1"); } }')
    page.locator('[data-execute="grade"]').click()
    expect(page.locator('#java-report.all-pass')).to_be_visible()
    page.wait_for_function("MasarProgress.read().passed.includes(1)")
    await_view(page, 'synced')
    assert row(A)['passedLabs'] == [1,2]
    assert page.evaluate("localStorage.getItem('masar-java-lab-1')") is None

    # Scope display on dashboard, account pause, then pending edit and reload.
    go(page, '/')
    expect(page.locator('[data-dashboard-labs]')).to_have_text('2')
    go(page, '/account/')
    await_view(page, 'synced')
    sync_card(page).get_by_role('button', name='Pause sync').click()
    await_view(page, 'paused')
    count = len(state['patches'])
    go(page, '/chapters/4/')
    page.locator('[data-mark]').click()
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'true')
    assert len(state['patches']) == count
    go(page, '/account/', 'ar')
    await_view(page, 'paused')
    assert page.evaluate('MasarProgress.status().pendingCount') == 1
    assert sync_card(page).get_by_role('button', name='استئناف المزامنة').is_visible()
    page.set_viewport_size({'width': 375, 'height': 812})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2')
    sync_card(page).get_by_role('button', name='استئناف المزامنة').click()
    await_view(page, 'synced')
    assert row(A)['completedChapters'] == [4]

    # Server unavailable: keep pending, do not write device legacy; verify after reload.
    go(page, '/chapters/5/')
    await_view(page, 'synced')
    state['progressOffline'] = True
    page.locator('[data-mark]').click()
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'true')
    await_view(page, 'unavailable')
    assert page.evaluate('MasarProgress.status().pendingCount') == 1
    assert 5 not in page.evaluate("JSON.parse(localStorage.getItem('java-campus-v1')).done")
    state['sessionOffline'] = True
    go(page, '/chapters/5/')
    expect(page.locator('[data-mark]')).to_have_attribute('aria-pressed', 'false')
    assert page.evaluate('MasarProgress.status().mode') == 'device'
    state['sessionOffline'] = state['progressOffline'] = False
    go(page, '/account/')
    await_view(page, 'synced')
    assert row(A)['completedChapters'] == [4,5]

    # An auth change signal hides the private scope in another open tab.
    other = context.new_page()
    other.on('pageerror', lambda e: errors.append(str(e)))
    go(other, '/chapters/4/')
    expect(other.locator('[data-mark]')).to_have_attribute('aria-pressed', 'true')
    go(page, '/account/')
    page.get_by_role('button', name='Sign out', exact=True).click()
    other.wait_for_function("MasarProgress.status().mode==='device'")
    expect(other.locator('[data-mark]')).to_have_attribute('aria-pressed', 'false')
    # The logout fixture must finish before replacing its shared cookie.
    # Wait for both tabs' verified guest state, not just hidden private scope.
    await_view(page, 'guest')
    await_view(other, 'guest')
    assert state['user'] is None
    state['user'] = B
    go(page, '/account/')
    sync_card(page).get_by_role('button', name='Enable chapter and lab sync').click()
    await_view(page, 'synced')
    assert page.evaluate('MasarProgress.read().done') == []
    assert page.evaluate('MasarProgress.read().passed') == []
    assert row(A)['completedChapters'] == [4,5]
    assert row(B)['completedChapters'] == []
    assert A not in page.evaluate('JSON.stringify(localStorage)') and B not in page.evaluate('JSON.stringify(localStorage)')
    assert all(set(p)=={'baseRevision','changes'} for _,p in state['patches'])
    assert not errors, errors
    context.close()
    browser.close()
print('PASS: Learning Sync UI — guest, opt-in, selective copy, chapter unmark, real lab grade, dashboard, pause, pending recovery, offline reload, logout, two accounts, AR/EN and mobile')
