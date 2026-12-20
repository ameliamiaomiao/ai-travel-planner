# Item F: port old Add/booking/reset flows to direct actions and the custom-item sheet.
"""Day-local unscheduled and time entry regressions, in isolated contexts.
All 18:00 values below are test-only.
"""
from test_full import dashboard_action
from test_full import open_add_menu
from test_full import card_action
import asyncio
from test_full import new, SITE, db_pointer
from playwright.async_api import async_playwright, expect

KEY = 'gonow:daybuilder:oahu-demo-2026-11'
async def expand_result(row):
    if await row.get_by_test_id('activity-day').count():
        return
    await row.get_by_test_id('activity-expand').click()

async def checks(browser, base, width):
    ctx, pg = await new(browser, base, width, 844, has_touch=width == 390)
    try:
        await pg.get_by_test_id('demo-oahu').click()
        from test_full import continue_prep
        await continue_prep(pg)
        await expect(pg.get_by_test_id('db-root')).to_be_visible()
        await pg.evaluate("window.__gonow.go('draft')")
        await expect(pg.get_by_test_id('draft-screen')).to_be_visible()
        await expect(pg.get_by_test_id('activity-search')).to_be_visible()
        if width == 390: await pg.get_by_test_id('tray-toggle').click()
        if width == 390:
            close = pg.get_by_test_id('tray-close')
            box = await close.bounding_box()
            assert box['width'] >= 44 and box['height'] >= 44
            await close.click()
            await expect(pg.get_by_test_id('tray-toggle')).to_have_attribute('aria-expanded', 'false')
            await expect(pg.get_by_test_id('tray-toggle')).to_be_focused()
            await pg.get_by_test_id('tray-toggle').click()
        day = pg.get_by_test_id('db-day-list')
        tray = pg.get_by_test_id('db-tray')
        search = pg.get_by_test_id('activity-search')
        await expect(pg.get_by_test_id('activity-result')).to_have_count(0)
        await expect(tray.locator('[data-db-id]')).to_have_count(0)
        await search.fill('parasail')
        card = pg.get_by_test_id('activity-result').first
        await expect(card).to_be_visible()
        await expand_result(card)
        await card.get_by_test_id('activity-add').click()
        item = tray.locator('[data-db-id]').first
        identity = await item.get_attribute('data-db-id')
        await expect(item.get_by_test_id('db-time')).to_have_count(0)
        if width == 390:
            await search.focus()
            await pg.keyboard.press('Escape')
            await expect(pg.get_by_test_id('tray-toggle')).to_have_attribute('aria-expanded', 'false')
            await expect(pg.get_by_test_id('tray-toggle')).to_be_focused()
        await pg.get_by_test_id('db-day-2026-11-27').click()
        if width == 390: await pg.get_by_test_id('tray-toggle').click()
        await expect(tray.locator('[data-db-id]')).to_have_count(0)
        await expect(day.locator('[data-db-id=senia]').get_by_test_id('db-time')).to_have_text('6:00 PM–8:00 PM')
        if width == 390:
            await search.focus()
            await pg.keyboard.press('Escape')
            await expect(pg.get_by_test_id('tray-toggle')).to_have_attribute('aria-expanded', 'false')
            await expect(pg.get_by_test_id('tray-toggle')).to_be_focused()
        await pg.get_by_test_id('db-day-2026-11-26').click()
        if width == 390: await pg.get_by_test_id('tray-toggle').click()
        await item.get_by_test_id('db-expand').click()
        await expect(item.get_by_test_id('db-detail')).to_be_visible()
        await item.get_by_test_id('db-expand').click()
        await item.get_by_test_id('schedule-item').focus()
        await pg.keyboard.press('Enter')
        dialog = pg.get_by_test_id('schedule-dialog')
        await dialog.locator('[name=start]').fill('19:00')
        await dialog.get_by_role('button', name='Schedule', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(tray.locator('[data-db-id]')).to_have_count(0)
        row = day.locator('[data-db-id="'+identity+'"]')
        await expect(row.get_by_test_id('db-time')).to_contain_text('7:00 PM')
        await expect(row).to_contain_text('Heads-up')
        lamer = day.locator('[data-db-id=lamer]')
        await expect(lamer.get_by_test_id('db-time')).to_have_text('7:30 PM–9:30 PM')
        # The direct button works by click, Enter and Space without opening detail.
        for key in ('click', 'Enter', 'Space'):
            button = row.get_by_test_id('db-time')
            if key == 'click': await button.click()
            else:
                await button.focus(); await pg.keyboard.press(key)
            await expect(row.get_by_test_id('activity-time-form')).to_be_visible()
            await expect(row.get_by_test_id('db-detail')).to_be_hidden()
            await pg.keyboard.press('Escape')
        await row.get_by_test_id('db-time').click()
        form = row.get_by_test_id('activity-time-form')
        await form.locator('[name=start]').fill('16:00')
        await form.locator('[name=end]').fill('17:00')
        await form.get_by_role('button', name='Save activity time').click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(row.get_by_test_id('db-time')).to_have_text('4:00 PM–5:00 PM')
        await row.get_by_test_id('db-time').click()
        await form.locator('[name=start]').fill('15:00')
        await form.get_by_role('button', name='Save activity time').click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(row.get_by_test_id('db-time')).to_have_text('3:00 PM–4:00 PM')
        assert await pg.evaluate("JSON.parse(localStorage.getItem('"+KEY+"')).days['2026-11-26'].items.find(i=>i.id==='"+identity+"').estimate")
        await row.get_by_test_id('db-time').click()
        await form.locator('[name=start]').fill('16:00')
        await form.locator('[name=end]').fill('15:00')
        await form.get_by_role('button', name='Save activity time').click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(form.get_by_test_id('activity-time-error')).not_to_be_empty()
        await form.locator('[name=duration]').fill('30')
        await form.locator('[name=end]').fill('17:00')
        await form.get_by_role('button', name='Save activity time').click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(row.get_by_test_id('db-time')).to_have_text('4:00 PM–5:00 PM')
        await row.get_by_test_id('db-time').click()
        await form.locator('[name=start]').fill('15:00')
        await form.get_by_role('button', name='Save activity time').click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        # Locked Diamond Head opens the time editor directly (no unlock step) and keeps its lock.
        diamond = day.locator('[data-db-id="2026-11-26-1"]')
        await diamond.get_by_test_id('db-time').click()
        await expect(pg.get_by_test_id('unlock-confirm')).to_have_count(0)
        await expect(diamond.get_by_test_id('activity-time-form')).to_be_visible()
        await expect(diamond.get_by_test_id('activity-time-form')).to_contain_text('stays locked')
        await pg.keyboard.press('Escape')
        await expect(diamond.get_by_test_id('db-time')).to_have_text('6:00 AM–7:30 AM')
        await expect(pg.get_by_test_id('activity-time-form')).to_have_count(0)
        photos = day.locator('[data-db-id=photos]')
        await photos.get_by_test_id('db-time').click()
        await expect(photos.get_by_test_id('activity-time-form')).to_be_visible()
        await expect(photos.get_by_test_id('db-detail')).to_be_hidden()
        await pg.keyboard.press('Escape')
        await expect(photos.get_by_test_id('activity-time-form')).to_have_count(0)
        # Duplicate without time gets a new id; the source is untouched.
        await (await card_action(pg, row, 'db-add-again')).click()
        dialog = pg.get_by_test_id('add-again-dialog')
        await expect(dialog.get_by_role('heading', name='Add it again')).to_be_visible()
        await pg.get_by_test_id('add-again-dialog').get_by_role('button', name='Add a copy', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        copy_id = await tray.locator('[data-db-id]').first.get_attribute('data-db-id')
        assert copy_id != identity
        await expect(row.get_by_test_id('db-time')).to_have_text('3:00 PM–4:00 PM')
        await (await card_action(pg, row, 'db-add-again')).click()
        dialog = pg.get_by_test_id('add-again-dialog')
        await expect(dialog.get_by_role('heading', name='Add it again')).to_be_visible()
        await expect(dialog).to_have_attribute('aria-labelledby', 'db-transfer-title')
        await dialog.locator('[name=start]').fill('18:00')
        await dialog.get_by_role('button', name='Add a copy', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        assert await day.locator('[data-db-id="'+identity+'"]').count() == 1
        assert await day.locator('[data-db-id^=instance-]').count() == 2
        await expect(row.get_by_test_id('db-time')).to_have_text('3:00 PM–4:00 PM')
        if width == 390: await pg.get_by_test_id('tray-toggle').click()
        await search.fill('parasail')
        await expand_result(card)
        await card.get_by_test_id('activity-edit-time').click()
        await expect(card.get_by_test_id('activity-time-choice')).to_have_count(3)
        await card.get_by_test_id('activity-time-choice').first.click()
        await expect(pg.get_by_test_id('activity-time-form')).to_be_visible()
        await pg.keyboard.press('Escape')
        # Mobile Schedule click and desktop pointer drag open the same scheduling step.
        if width == 390:
            toggle = pg.get_by_test_id('tray-toggle')
            if await toggle.get_attribute('aria-expanded') == 'false':
                await toggle.click()
            await tray.locator('[data-db-id="'+copy_id+'"]').get_by_test_id('schedule-item').click()
        else:
            await db_pointer(pg, (await card_action(pg, tray.locator('[data-db-id="'+copy_id+'"]'), 'db-handle')), day.locator('[data-db-id=lamer]'), after=True)
        await expect(pg.get_by_test_id('schedule-dialog')).to_be_visible()
        await pg.get_by_test_id('schedule-dialog').locator('[name=start]').fill('14:00')
        await pg.get_by_test_id('schedule-dialog').get_by_role('button', name='Schedule', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(tray.locator('[data-db-id]')).to_have_count(0)
        # Moving preserves the id, including a subsequent move with time.
        await (await card_action(pg, row, 'db-move-day')).click()
        dialog = pg.get_by_test_id('move-day-dialog')
        await expect(dialog.get_by_role('heading', name='Move to another day')).to_be_visible()
        await expect(dialog).to_have_attribute('aria-labelledby', 'db-transfer-title')
        await dialog.locator('[name=date]').select_option('2026-11-27')
        await dialog.locator('[name=start]').fill('')
        await dialog.get_by_role('button', name='Move', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(tray.locator('[data-db-id="'+identity+'"]').get_by_test_id('db-time')).to_have_count(0)
        raw = await pg.evaluate("JSON.parse(localStorage.getItem('"+KEY+"')).days")
        assert not any(i['id'] == identity for i in raw['2026-11-26']['items'])
        assert next(i for i in raw['2026-11-27']['unscheduled'] if i['id'] == identity)['preferred'] is None
        exported = await pg.evaluate('DayBuilder.exportState()')
        imported = await pg.evaluate('data=>DayBuilder.importDays(data)', exported)
        assert imported['days']['2026-11-27']['unscheduled'][0]['id'] == identity
        await pg.reload()
        await dashboard_action(pg, 'edit-draft')
        await expect(pg.get_by_test_id('draft-screen')).to_be_visible()
        await expect(pg.get_by_test_id('db-root')).to_be_visible()
        if width == 390:
            await pg.get_by_test_id('tray-toggle').click()
            await search.focus()
            await pg.keyboard.press('Escape')
            await expect(pg.get_by_test_id('tray-toggle')).to_have_attribute('aria-expanded', 'false')
            await expect(pg.get_by_test_id('tray-toggle')).to_be_focused()
        await pg.get_by_test_id('db-day-2026-11-27').click()
        await expect(pg.get_by_test_id('needs-time')).to_have_count(0)
        await pg.evaluate("""id => {
            const day = DayBuilder.getDay();
            const item = (day.unscheduled || []).find(i => i.id === id);
            if (!item) throw new Error('missing unscheduled item');
            DayBuilder.addToDay('2026-11-27', {title: item.title, time: '12:00', duration: item.duration, place: item.place});
        }""", identity)
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        row = day.locator('[data-db-id="'+identity+'"]')
        await (await card_action(pg, row, 'db-move-day')).click()
        dialog = pg.get_by_test_id('move-day-dialog')
        await expect(dialog.get_by_role('heading', name='Move to another day')).to_be_visible()
        await expect(dialog).to_have_attribute('aria-labelledby', 'db-transfer-title')
        await dialog.locator('[name=date]').select_option('2026-11-26')
        await dialog.locator('[name=start]').fill('18:00')
        await dialog.get_by_role('button', name='Move', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(row.get_by_test_id('db-time')).to_contain_text('6:00 PM')
        # Reservations require explicit unlock; declining does nothing.
        await (await card_action(pg, lamer, 'db-move-day')).click()
        await pg.get_by_test_id('unlock-decline').click()
        await expect(lamer.get_by_test_id('db-time')).to_have_text('7:30 PM–9:30 PM')
        await expect(pg.get_by_test_id('move-day-dialog')).to_have_count(0)
        # Time edits on a reservation open directly (no unlock); closing without saving changes nothing.
        await lamer.get_by_test_id('db-time').click()
        await expect(pg.get_by_test_id('unlock-confirm')).to_have_count(0)
        await expect(lamer.get_by_test_id('activity-time-form')).to_be_visible()
        await pg.keyboard.press('Escape')
        await expect(lamer.get_by_test_id('db-time')).to_have_text('7:30 PM–9:30 PM')
        await expect(pg.get_by_test_id('activity-time-form')).to_have_count(0)
        await lamer.get_by_test_id('db-time').click()
        form = lamer.get_by_test_id('activity-time-form')
        await form.locator('[name=start]').fill('18:00')
        await form.get_by_role('button', name='Save activity time').click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        await expect(lamer.get_by_test_id('db-time')).to_have_text('6:00 PM–8:00 PM')
        # Item F: edited bookings stay; removed non-booked suggestions return.
        # Use plain breakfast: generated return transport re-derives with a changed title.
        # Removal keeps the item in Needs a time; only the day row disappears.
        suggestion = day.locator('[data-db-zone=day][data-db-id="2026-11-26-4"]')
        suggestion_title = ''.join((await suggestion.get_by_test_id('db-activity').locator('strong').first.text_content()).split())
        await (await card_action(pg, suggestion, 'db-remove')).click()
        await expect(suggestion).to_have_count(0)
        # Needs a time is outside db-day-list, so locate its tray from the page.
        await expect(pg.get_by_test_id('needs-time')).to_have_count(0)
        await open_add_menu(pg)
        await pg.get_by_test_id('day-reset').click();await pg.get_by_test_id('day-reset-confirm').click()
        await expect(lamer.get_by_test_id('db-time')).to_have_text('6:00 PM–8:00 PM')
        # Reset restores the day row and removes its untimed tray copy.
        await expect(suggestion).to_have_count(1)
        await expect(pg.get_by_test_id('needs-time')).to_have_count(0)
        # Reset preserves title content regardless of layout whitespace.
        assert ''.join((await suggestion.get_by_test_id('db-activity').locator('strong').first.text_content()).split()) == suggestion_title
        await expect(tray.locator('[data-db-id]')).to_have_count(0)
        await pg.evaluate("DayBuilder.addToDay('2026-11-26',{title:'Reset sentinel'})")
        # Untimed items stay off the day view; the unscheduled box is gone.
        await expect(pg.get_by_test_id('needs-time')).to_have_count(0)
        assert await tray.locator('[data-db-id]').count() == 0
        await open_add_menu(pg)
        await pg.get_by_test_id('day-reset').click();await pg.get_by_test_id('day-reset-confirm').click()
        await expect(tray.locator('[data-db-id]')).to_have_count(0)
        assert await pg.evaluate("!(DayBuilder.exportState()?.d?.['2026-11-26']?.u?.length)")
        # A generated snapshot includes unscheduled intent but ICS excludes it.
        if width == 390:
            if await pg.get_by_test_id('tray-toggle').get_attribute('aria-expanded') == 'false':
                await pg.get_by_test_id('tray-toggle').click()
        await search.fill('Magic')
        unscheduled_title = 'Magic Island sunset'
        await expect(card.get_by_role('heading', name=unscheduled_title, exact=True)).to_be_visible()
        await expand_result(card)
        await expect(card.get_by_test_id('activity-add-time')).to_have_value('')
        await card.get_by_test_id('activity-add').click()
        await expect(tray.locator('[data-db-id]').first.locator('strong').first).to_have_text(unscheduled_title)
        frozen_export = await pg.evaluate('DayBuilder.exportState()')
        assert frozen_export['d']['2026-11-26']['u'][0]['title'] == unscheduled_title
        await pg.evaluate('DayBuilder.print(true)')
        assert await pg.locator('.db-print-all .db-print-day').count() >= 5
        await pg.evaluate('DayBuilder.print(false)')
        if width == 390:
            await search.focus()
            await pg.keyboard.press('Escape')
            await expect(pg.get_by_test_id('tray-toggle')).to_have_attribute('aria-expanded', 'false')
        await pg.get_by_test_id('generate-plan').click()
        section = pg.get_by_test_id('unscheduled-section')
        await expect(section.get_by_role('heading', name='Unscheduled', exact=True)).to_be_visible()
        await expect(section.locator('li')).to_have_text([unscheduled_title])
        await expect(section.locator('[data-testid=db-time], time, input, button')).to_have_count(0)
        assert await section.text_content() == 'Unscheduled' + unscheduled_title
        before = await pg.evaluate('window.__gonow.buildICS()')
        assert 'Magic Island' not in before
        await pg.get_by_test_id('logo').click()
        await dashboard_action(pg, 'edit-draft')
        await (await card_action(pg, day.locator('[data-db-id=photos]'), 'db-move-day')).click()
        dialog = pg.get_by_test_id('move-day-dialog')
        await expect(dialog.get_by_role('heading', name='Move to another day')).to_be_visible()
        await expect(dialog).to_have_attribute('aria-labelledby', 'db-transfer-title')
        await dialog.locator('[name=date]').select_option('2026-11-26')
        await dialog.locator('[name=start]').fill('')
        await dialog.get_by_role('button', name='Move', exact=True).click()
        if await pg.get_by_test_id('move-conflict').count(): await pg.get_by_test_id('conflict-keep').click()
        assert await tray.locator('[data-db-id=photos]').count() == 1
        await pg.get_by_test_id('logo').click()
        await dashboard_action(pg, 'view-finished')
        await expect(pg.get_by_test_id('finished-banner')).to_be_visible()
        await expect(section.get_by_role('heading', name='Unscheduled', exact=True)).to_be_visible()
        await expect(section.locator('li')).to_have_text([unscheduled_title])
        await expect(section.locator('[data-testid=db-time], time, input, button')).to_have_count(0)
        assert await section.text_content() == 'Unscheduled' + unscheduled_title
        after = await pg.evaluate('window.__gonow.buildICS()')
        assert 'Magic Island' not in after
        assert [line for line in after.splitlines() if not line.startswith('DTSTAMP:')] == [
            line for line in before.splitlines() if not line.startswith('DTSTAMP:')
        ]
        snapshot = await pg.evaluate('DayBuilder.exportState()')
        assert snapshot['d']['2026-11-26']['u'][0]['title'] == unscheduled_title
        assert not snapshot['d'].get('2026-11-27', {}).get('u')
        print('PASS unscheduled/time/snapshot', width)
    finally:
        await ctx.close()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for width in (1280, 390):
            await checks(browser, (SITE/'index.html').resolve().as_uri(), width)
        await browser.close()
if __name__ == '__main__': asyncio.run(main())
