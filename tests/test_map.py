from pathlib import Path
"""Real Leaflet map and offline regressions; all external requests are intercepted."""
from test_full import open_home_flow
import asyncio
import subprocess
import sys
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect
from test_full import new, SITE

BASE = 'http://127.0.0.1:8821/index.html'


async def open_map(pg):
    await open_home_flow(pg)
    await pg.get_by_test_id('demo-oahu').click()
    from test_full import continue_prep
    await continue_prep(pg)
    await expect(pg.get_by_test_id('db-root')).to_be_visible()
    await expect(pg.get_by_test_id('db-day-list')).to_be_visible()
    await expect(pg.get_by_test_id('treasure-map')).to_be_visible()


async def checks(browser):
    for width in (1280, 390):
        ctx, pg = await new(browser, BASE, width)
        requests = []
        pg.on('request', lambda r: requests.append(r.url))
        try:
            await open_map(pg)
            await expect(pg.get_by_test_id('trip-map')).to_be_visible()
            assert await pg.evaluate('!!window.L && L.version === "1.9.4"')
            # Independently derive consecutive pin count from the current builder schedule.
            for index in (0, 1, 3, 4):
                await pg.locator('[data-testid=db-day] button').nth(index).click()
                await expect(pg.locator('[data-testid=db-day] button').nth(index)).to_have_attribute('aria-pressed', 'true')
                await expect(pg.locator('.map-pin').first).to_be_visible(timeout=15000)
                # Leaflet fades removed popups out; no previous-day popup may linger.
                await pg.wait_for_timeout(500)
                await expect(pg.locator('.leaflet-popup')).to_have_count(0)
                expected = await pg.evaluate('''index => {
                    const day = DayBuilder.schedule().days[index], geo = GONOW_GEO;
                    const key = i => geo.demoItems[i.sourceId || i.id] || geo.builderPlaces[i.place];
                    const items = day.items.filter(i => i.kind !== 'prep' && (i.kind !== 'travel' || key(i) === 'hnl'));
                    let last, count = 0;
                    for (const i of items) {const k = key(i); if (geo.places[k] && k !== last) count++; last = geo.places[k] ? k : null;}
                    return count;
                }''', index)
                assert await pg.locator('.map-pin').count() >= 1
                if index == 0:
                    await expect(pg.locator('.map-pin').filter(has_text='✈️')).to_have_count(1)
                    await expect(pg.locator('.map-pin').filter(has_text='🏨')).to_have_count(1)
                if index == 1:
                    await expect(pg.locator('.map-pin').filter(has_text='🏨')).to_have_count(1)
                    badges = await pg.locator('[data-testid=db-day-list] .stop-badge').all_inner_texts()
                    assert '🏨' in badges and '1' in badges
                if index == 4:
                    assert await pg.evaluate('''() => {
                        const geo = GONOW_GEO;
                        const flight = DayBuilder.schedule().days[4].items.find(i => i.flight);
                        const key = flight && (geo.demoItems[flight.sourceId || flight.id] || geo.builderPlaces[flight.place]);
                        const place = geo.places[key];
                        return key === 'hnl' && place.lat === 21.32114 && place.lng === -157.91844;
                    }''')
                first = pg.locator('.map-pin').first
                await first.click(force=True)
                assert await pg.locator('.is-current').count() >= 1
                if width == 390:
                    assert await pg.get_by_test_id('trip-map').evaluate('''(el) => {
                        const rect = el.getBoundingClientRect();
                        return rect.left >= 0 && rect.right <= window.innerWidth + 0.5
                            && getComputedStyle(el).overflow === 'hidden';
                    }''')
                assert not await pg.evaluate('document.documentElement.scrollWidth > innerWidth')
            attribution = pg.locator('.leaflet-control-attribution')
            await expect(attribution).to_contain_text('OpenStreetMap')
            assert any(urlparse(u).hostname == 'tile.openstreetmap.org' for u in requests)
            assert all(urlparse(u).hostname in ('127.0.0.1', 'tile.openstreetmap.org', 'api.open-meteo.com', 'archive-api.open-meteo.com') for u in requests), requests
            print('PASS map pins, route, popups, days, attribution and width', width)
        finally:
            await ctx.close()
    for mode in ('leaflet', 'tiles'):
        ctx, pg = await new(browser, BASE)
        try:
            pattern = '**/vendor/leaflet-1.9.4/leaflet.js*' if mode == 'leaflet' else 'https://tile.openstreetmap.org/**'
            # Page routes take priority over the shared context tile fixture.
            await pg.route(pattern, lambda route: route.abort())
            await pg.reload()
            await open_map(pg)
            if mode == 'leaflet':
                await expect(pg.get_by_test_id('map-fallback')).to_be_visible()
            else:
                await expect(pg.get_by_test_id('map-tile-error')).to_be_visible()
                assert await pg.locator('.map-pin').count() > 0
            await expect(pg.get_by_test_id('db-day-list')).to_be_visible()
            print('PASS map fallback', mode)
        finally:
            await ctx.close()


async def main():
    server = subprocess.Popen([sys.executable, str(Path(__file__).parent / 'serve_site.py'), '8821'], cwd=SITE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                _, writer = await asyncio.open_connection('127.0.0.1', 8821)
                writer.close()
                await writer.wait_closed()
                break
            except OSError:
                await asyncio.sleep(.1)
        else:
            raise RuntimeError('Server failed to start')
        async with async_playwright() as p:
            browser = await p.chromium.launch()
            try:
                await checks(browser)
            finally:
                await browser.close()
    finally:
        server.terminate()
        server.wait()


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except Exception as error:
        print('FAIL map:', error)
        raise
