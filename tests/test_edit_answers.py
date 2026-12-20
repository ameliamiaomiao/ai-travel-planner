"""Edit my answers: jump to Dates, change the trip length, save, and return to the itinerary."""
import asyncio
import subprocess
import sys
from playwright.async_api import async_playwright

async def main():
    server = subprocess.Popen([sys.executable, 'tests/serve_site.py', '8831'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    await asyncio.sleep(0.4)
    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch()
            page = await browser.new_page(viewport={'width': 1280, 'height': 900})
            await page.add_init_script("try{sessionStorage.setItem('gonow:signin-nudge','1')}catch(e){}")
            await page.goto('http://127.0.0.1:8831/index.html?lang=zh-Hans&fast=1')
            await page.get_by_test_id('home-destination').fill('Oahu')
            await page.get_by_test_id('start-new-trip').click()
            await page.get_by_test_id('start-from').fill('Los Angeles')
            await page.get_by_test_id('start-next').click()
            await page.get_by_test_id('date-start').fill('2027-03-02')
            await page.get_by_test_id('date-end').fill('2027-03-05')
            await page.get_by_test_id('q-continue').click()
            if await page.get_by_test_id('arrival-flight').count():
                await page.get_by_test_id('q-continue').click()
            await page.locator('input[name=budgetChoice][value="3000"]').click()
            await page.get_by_test_id('q-continue').click()
            await page.locator('input[name=who][value=couple]').click()
            await page.get_by_test_id('q-continue').click()
            await page.locator('[data-age]').nth(0).fill('30')
            await page.locator('[data-age]').nth(1).fill('31')
            await page.get_by_test_id('q-continue').click()
            await page.locator('input[name=styles][value=scenic]').click()
            await page.get_by_test_id('q-continue').click()
            await page.get_by_test_id('fork-no').click()
            await page.get_by_test_id('pick-next').wait_for()
            await page.get_by_test_id('pick-next').click()
            await page.get_by_test_id('pick-food').wait_for()
            before = await page.evaluate('({who: window.__gonow.state.answers.who, budget: window.__gonow.state.answers.budget, styles: window.__gonow.state.answers.styles.slice(), ages: window.__gonow.state.answers.ages.slice()})')
            await page.get_by_test_id('pick-next').click()
            await page.locator('[data-testid=db-more]').first.wait_for()
            await page.get_by_test_id('change-answers').click()
            await page.get_by_test_id('edit-steps').wait_for()
            await page.get_by_test_id('edit-step-dates').click()
            await page.get_by_test_id('date-end').fill('2027-03-07')
            await page.get_by_test_id('q-save-trip').click()
            await page.locator('[data-testid=db-more]').first.wait_for()
            after = await page.evaluate('({screen: window.__gonow.state.screen, end: window.__gonow.state.plan.end, who: window.__gonow.state.answers.who, budget: window.__gonow.state.answers.budget, styles: window.__gonow.state.answers.styles.slice(), ages: window.__gonow.state.answers.ages.slice(), days: window.__gonow.state.plan.days.length, editing: !!window.__gonow.state.editingAnswers})')
            assert after['screen'] == 'plan', after
            assert after['end'] == '2027-03-07', after
            assert after['days'] == 6, after
            assert after['who'] == before['who'] and after['budget'] == before['budget'], (before, after)
            assert after['styles'] == before['styles'] and after['ages'] == before['ages'], (before, after)
            assert after['editing'] is False
            assert await page.get_by_test_id('edit-steps').count() == 0
            assert await page.get_by_test_id('q-continue').count() == 0
            print('PASS edit answers jumps to dates, saves one change, and returns to the itinerary')
            await browser.close()
    finally:
        server.terminate()

asyncio.run(main())
