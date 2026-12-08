// End-to-end smoke test: run against a live backend + frontend (see README "Checks").
//   node e2e/smoke.mjs [baseUrl] [screenshotDir]
// Uses a stand-in or real Ollama; the margin check only needs *some* reply.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const BASE = process.argv[2] ?? 'http://localhost:5173'
const SHOTS = process.argv[3]
const shot = async (page, name) => {
    if (!SHOTS) return
    await page.waitForTimeout(400) // let fade-in animations finish
    await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

const browser = await chromium.launch()
const errors = []
const watch = (page) => {
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
}

try {
    // 1. First run: welcome screen creates notebooks.
    const ctx = await browser.newContext({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: 2, colorScheme: 'light' })
    const page = await ctx.newPage()
    watch(page)
    await page.goto(BASE)
    await page.getByText('A place to think things through.').waitFor()
    await shot(page, '1-welcome')
    await page.getByRole('button', { name: /Create 3 notebooks/ }).click()
    await page.getByText('Your notebooks are ready.').waitFor()

    // 2. New note (Alt+N): type a title, Enter moves to the body.
    await page.keyboard.press('Alt+KeyN')
    const title = page.getByLabel('Title')
    await title.waitFor()
    await title.fill('Partial observability')
    await title.press('Enter')
    await page.keyboard.type('Agents have to act without seeing the full state of the world.')
    await page.getByText('Saved', { exact: true }).waitFor()

    // 3. Create a second note from the switcher, move it to another notebook.
    await page.keyboard.press('Control+KeyK')
    await page.getByPlaceholder('Find a note, or type a new title…').fill('Deciding without the full picture')
    await page.keyboard.press('Enter')
    await page.waitForURL(/\/n\//)
    await page.locator('.cm-content').click()
    await page.keyboard.type('I keep making choices with missing information. Maybe this is like [[Partial')
    await page.locator('.cm-tooltip-autocomplete li', { hasText: 'Partial observability' }).waitFor()
    await page.keyboard.press('Enter')
    await page.keyboard.type(' in RL.')
    await page.getByRole('button', { name: 'Note actions' }).click()
    await page.getByRole('menuitem', { name: 'Move to…' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Research' }).click()
    await page.getByText('Moved to Research.').waitFor()
    await page.getByText('Saved', { exact: true }).waitFor()

    // 4. Everything survives a reload.
    await page.reload()
    await page.locator('.cm-content').waitFor()
    const body = await page.locator('.cm-content').innerText()
    assert.match(body, /\[\[Partial observability\]\] in RL\./)
    assert.equal(await page.locator('nav[aria-label="Breadcrumb"]').innerText().then((t) => t.split('\n')[0]), 'Research')

    // 5. Ask the thinking partner (Shift+Enter): reply streams into the margin and is kept.
    await page.locator('.cm-content').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Enter')
    await page.locator('aside[aria-label="Side panel"] article').first().waitFor({ timeout: 60000 })
    await page.getByRole('button', { name: /Ask about this page/ }).waitFor({ timeout: 60000 })
    await shot(page, '2-note-light')

    // 6. Ctrl-click the link: opens the target; its backlinks show the source note.
    await page.keyboard.down('Control')
    await page.locator('.cm-wikilink').first().click()
    await page.keyboard.up('Control')
    await page.getByLabel('Title').and(page.locator('textarea')).waitFor()
    await page.waitForFunction(() => document.querySelector('textarea[aria-label="Title"]')?.value === 'Partial observability')
    await page.getByRole('tab', { name: 'Backlinks' }).click()
    await page.getByRole('link', { name: /Deciding without the full picture/ }).waitFor()
    await shot(page, '3-backlinks')

    // 7. Dark theme and the switcher.
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByRole('tab', { name: 'Margin' }).click()
    await page.getByRole('link', { name: /Deciding without the full picture/ }).first().click().catch(() => {})
    await page.getByRole('link', { name: 'Deciding without the full picture' }).click()
    await page.locator('aside[aria-label="Side panel"] article').first().waitFor()
    await shot(page, '4-note-dark')
    await page.keyboard.press('Control+KeyK')
    await page.getByPlaceholder('Find a note, or type a new title…').fill('part')
    await shot(page, '5-switcher-dark')
    await page.keyboard.press('Escape')
    await ctx.close()

    // 8. Old browser-only data is moved into the backend once.
    const old = await browser.newContext({ viewport: { width: 1360, height: 820 } })
    await old.addInitScript(() => {
        if (localStorage.getItem('thingly:notebooks')) return
        localStorage.setItem('thingly:notebooks', JSON.stringify([{ id: 'legacy-1', title: 'Old page', createdAt: 1783900000000, updatedAt: 1783900500000 }]))
        localStorage.setItem('thingly:editor:legacy-1', JSON.stringify([
            { id: 'a', type: 'user', text: 'Why do I procrastinate?' },
            { id: 'b', type: 'ai', text: 'Is it the task or the uncertainty?' },
        ]))
    })
    const oldPage = await old.newPage()
    watch(oldPage)
    await oldPage.goto(BASE)
    await oldPage.getByText(/Moved 1 page from the old version/).waitFor()
    await oldPage.getByRole('link', { name: /Old page/ }).click()
    await oldPage.getByText('Is it the task or the uncertainty?').waitFor()
    await oldPage.reload()
    await oldPage.getByRole('link', { name: /Old page/ }).waitFor()
    const imported = await oldPage.getByRole('link', { name: /Old page/ }).count()
    assert.equal(imported, 1, 'import must not duplicate on reload')

    assert.deepEqual(errors, [], `browser errors:\n${errors.join('\n')}`)
    console.log('e2e smoke: all checks passed')
} catch (err) {
    for (const ctx of browser.contexts()) for (const pg of ctx.pages()) await shot(pg, 'failure').catch(() => {})
    throw err
} finally {
    await browser.close()
}
