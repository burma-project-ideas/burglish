import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { loadModule } from './modules.mjs';

const codes = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, ArrowUp: 38, ArrowDown: 40, Backspace: 8, F2: 113, F8: 119 };

async function editor(t, initialText = '', suggestionListener) {
    const dom = new JSDOM('<div id="host"><textarea id="testarea"></textarea></div>', { runScripts: 'outside-only', pretendToBeVisual: true });
    t.after(() => dom.window.close());
    const { window } = dom;
    const { document } = window;
    window.CSS ??= { escape: value => value };
    const app = await loadModule('BurglishBlazor/Pages/Home.razor.js', {
        context: dom.getInternalVMContext(),
        assetPaths: { '../js/burglish-engine.js': 'BurglishBlazor/wwwroot/js/burglish-engine.js' }
    });
    document.getElementById('testarea').value = initialText;
    app.initialize(document.getElementById('host'), document.getElementById('testarea'), suggestionListener);
    const input = document.getElementById('testarea');
    input.focus();
    function nativeEdit(data, inputType) {
        if (!input.dispatchEvent(new window.InputEvent('beforeinput', { data, inputType, bubbles: true, cancelable: true }))) return false;
        const end = input.selectionEnd;
        const start = inputType === 'deleteContentBackward' && input.selectionStart === end
            ? Math.max(0, end - 1) : input.selectionStart;
        input.setRangeText(data ?? '', start, end, 'end');
        input.dispatchEvent(new window.InputEvent('input', { data, inputType, bubbles: true }));
        return true;
    }
    function press(key, options = {}) {
        const keyCode = options.keyCode ?? codes[key] ?? key.toUpperCase().charCodeAt(0);
        const event = new window.KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true, ...options });
        const allowed = input.dispatchEvent(event);
        if (allowed && key === 'Backspace') nativeEdit(null, 'deleteContentBackward');
        else if (allowed && key.length === 1) nativeEdit(key, 'insertText');
        else if (allowed && key === 'Enter') nativeEdit('\n', 'insertLineBreak');
        input.dispatchEvent(new window.KeyboardEvent('keyup', { key, keyCode, bubbles: true }));
        return allowed;
    }
    return { app, document, window, input, press, nativeEdit,
        type(text) { for (const char of text) press(char); },
        menu: document.getElementById('testareadrop'),
        control(id) { return document.getElementById(`chktestarea${id}`); },
        setText(text) { input.value = text; input.setSelectionRange(text.length, text.length); }
    };
}

test('GreetingCandidatesCommitByEnterAndConvertToUnicode', async t => {
    const unit = await editor(t);
    unit.type('mingalar');
    assert.match(unit.menu.textContent, /mingalar မဂၤလာ/);
    assert.equal(unit.menu.style.visibility, 'visible');
    unit.press('Enter'); unit.press(' '); unit.type('par'); unit.press('Enter');
    assert.equal(unit.input.value, 'မဂၤလာ ပါ');
    assert.equal(unit.app.getUnicodeText(), 'မင်္ဂလာ ပါ');
    assert.equal(unit.menu.style.visibility, 'hidden');
});

test('EnterNotifiesMyWordWithEachAcceptedGreetingAndAllowsANewLine', async t => {
    const calls = [];
    const unit = await editor(t, '', { async invokeMethodAsync(method, text) { calls.push([method, text]); } });
    unit.type('mingalar');
    assert.deepEqual(calls, []);
    unit.press('Enter'); unit.press(' '); unit.type('par'); unit.press('Enter');
    assert.deepEqual(calls, [
        ['AcceptSuggestionAsync', 'မင်္ဂလာ'],
        ['AcceptSuggestionAsync', 'မင်္ဂလာ ပါ']
    ]);
    assert.equal(unit.press('Enter'), true);
    assert.equal(unit.input.value, 'မဂၤလာ ပါ\n');
    assert.equal(calls.length, 2);
});

test('DismissedAndTabAcceptedSuggestionsDoNotNotifyMyWord', async t => {
    const calls = [];
    const unit = await editor(t, '', { async invokeMethodAsync(...args) { calls.push(args); } });
    unit.type('ka'); unit.press('Escape'); unit.press('Enter');
    unit.type('ka'); unit.press('Tab');
    assert.equal(unit.input.value, 'ka\nက');
    assert.deepEqual(calls, []);
});

test('ArrowSpaceTabAndDigitPickTheDisplayedCandidate', async t => {
    const unit = await editor(t);
    unit.type('ka'); unit.press('ArrowDown'); unit.press('ArrowDown');
    assert.equal(unit.menu.querySelector('.Nh').textContent.trim(), '1. ka ခ');
    unit.press('ArrowUp'); unit.press(' ');
    assert.equal(unit.menu.querySelector('.Nh').textContent.trim(), '1. ka ခ');
    assert.equal(unit.press('Tab'), false);
    assert.equal(unit.input.value, 'ခ');
    unit.type('ka'); unit.press('0', { code: 'Digit0' });
    assert.equal(unit.input.value, 'ခက');
});

test('MouseSelectsTheCandidateUnderThePointer', async t => {
    const unit = await editor(t);
    unit.type('ka');
    await Promise.resolve();
    const second = unit.document.getElementById('wOtestarea1');
    for (const event of ['mouseenter', 'mousedown', 'mouseup']) {
        second.dispatchEvent(new unit.window.MouseEvent(event, { bubbles: true }));
    }
    assert.equal(unit.input.value, 'ခ');
    assert.equal(unit.menu.style.visibility, 'hidden');
});

test('EscapeAndShiftTabDismissSuggestionsAndEmptyTabAllowsNavigation', async t => {
    const unit = await editor(t);
    assert.equal(unit.press('Tab'), true);
    unit.type('ka');
    assert.equal(unit.press('Tab', { shiftKey: true }), true);
    assert.equal(unit.menu.style.visibility, 'hidden');
    assert.equal(unit.input.value, 'ka');
    unit.press(' '); unit.type('ka'); unit.press('Escape'); unit.press('Enter');
    assert.equal(unit.input.value, 'ka ka\n');
});

test('F2AndF8DismissOpenSuggestionsAndTypewriterConvertsKeys', async t => {
    const unit = await editor(t);
    unit.type('ka'); unit.press('F2');
    assert.equal(unit.control('K6').checked, false);
    assert.equal(unit.menu.style.visibility, 'hidden');
    unit.type('ka');
    assert.equal(unit.input.value, 'kaka');
    unit.press('F2'); unit.type('ka'); unit.press('F8');
    assert.equal(unit.menu.style.visibility, 'hidden');
    assert.equal(unit.control('Qo').checked, true);
    unit.setText(''); unit.type('u');
    assert.equal(unit.input.value, 'က');
    unit.press('F8'); unit.type('abc');
    assert.equal(unit.input.value, 'ကabc');
});

test('NumericMenuUsesShiftDigitsAndLeavesPunctuationAfterEscape', async t => {
    const unit = await editor(t);
    unit.type('123');
    await Promise.resolve();
    assert.ok(unit.menu.querySelector('.numeric-suggestion-tip'));
    unit.press(')', { code: 'Digit0', keyCode: 48, shiftKey: true });
    assert.equal(unit.input.value, '၁၂၃');
    unit.press(' '); unit.type('123'); unit.press('Escape');
    unit.press('!', { code: 'Digit1', keyCode: 49, shiftKey: true });
    assert.equal(unit.input.value, '၁၂၃ 123!');
});

test('MobileEditsWithoutKeydownCanBackspaceAndAccept', async t => {
    const unit = await editor(t);
    unit.nativeEdit('ka', 'insertText');
    assert.match(unit.menu.textContent, /ka က/);
    unit.nativeEdit(null, 'deleteContentBackward');
    assert.equal(unit.input.value, 'k');
    unit.nativeEdit('a', 'insertText');
    assert.equal(unit.nativeEdit('\n', 'insertLineBreak'), false);
    assert.equal(unit.input.value, 'က');
});

test('BackspaceRefreshesCandidatesAndUnknownInputStaysLiteral', async t => {
    const unit = await editor(t);
    unit.type('ka'); unit.press('Backspace');
    assert.match(unit.menu.textContent, /0\. k က/);
    unit.press('Enter');
    assert.equal(unit.input.value, 'က');
    unit.type('xyzzy');
    assert.match(unit.menu.textContent, /No Items available/);
    unit.press('Enter');
    assert.equal(unit.input.value, 'ကxyzzy\n');
});

test('TipsAndFollowCursorControlsChangeSuggestionPresentation', async t => {
    const unit = await editor(t);
    Object.defineProperty(unit.input, 'offsetHeight', { value: 200 });
    unit.type('ka');
    assert.ok(unit.menu.querySelector('#helptestarea'));
    assert.notEqual(unit.menu.style.top, '200px');
    unit.press('Escape'); unit.setText('');
    unit.control('K3').click(); unit.control('Qe').click();
    unit.type('ka');
    assert.equal(unit.menu.querySelector('#helptestarea'), null);
    assert.equal(unit.menu.style.top, '200px');
    assert.match(unit.menu.textContent, /0\. ka က/);
});

test('KnownSyllablesControlSwitchesBetweenLiteralInputAndAutomaticConversion', async t => {
    const unit = await editor(t);
    assert.equal(unit.control('hq').checked, true);
    unit.type('kax');
    assert.equal(unit.input.value, 'kax');
    unit.press('Escape'); unit.setText('');
    unit.control('hq').click();
    unit.type('kax');
    assert.equal(unit.input.value, 'ကx');
});

test('InputAndSyntaxCorrectionNormalizeTallAaWithoutMovingSelection', async t => {
    const unit = await editor(t);
    unit.setText('မါ ခါ'); unit.input.setSelectionRange(1, 2);
    unit.input.dispatchEvent(new unit.window.InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
    assert.equal(unit.input.value, 'မာ ခါ');
    assert.deepEqual([unit.input.selectionStart, unit.input.selectionEnd], [1, 2]);
    unit.setText('မါ'); unit.document.getElementById('btntestareaNW').click();
    assert.equal(unit.input.value, 'မာ');
});

test('OpeningUnicodeTextSetsTheSharedEditorFontAndDismissesCandidates', async t => {
    const unit = await editor(t);
    unit.type('ka');
    unit.app.setUnicodeText('မင်္ဂလာ ပါ');
    assert.equal(unit.input.value, 'မင်္ဂလာ ပါ');
    assert.equal(unit.document.getElementById('Nk').value, 'Myanmar3');
    assert.equal(unit.app.getUnicodeText(), 'မင်္ဂလာ ပါ');
    assert.equal(unit.menu.style.visibility, 'hidden');
    assert.equal(unit.input.selectionStart, 0);
});

test('CharacterBoardCanInsertAndHideAndControlsHaveAccessibleNames', async t => {
    const unit = await editor(t);
    const control = unit.control('NW');
    assert.equal(control.getAttribute('aria-label'), 'Characters List');
    assert.equal(unit.document.getElementById('Nk').getAttribute('aria-label'), 'Output font');
    control.click();
    const board = unit.document.getElementById('hQ');
    assert.notEqual(board.style.display, 'none');
    await Promise.resolve();
    board.querySelector('#Na span').click();
    assert.equal(unit.input.value, board.querySelector('#Na span').textContent.replace(/[-\s]/g, ''));
    control.click();
    assert.equal(board.style.display, 'none');
});

test('CharacterBoardDragTracksCapturedPointerAndClampsTheBoardToTheViewport', async t => {
    const unit = await editor(t);
    unit.control('NW').click();
    const board = unit.document.getElementById('hQ');
    const handle = board.firstElementChild;
    Object.defineProperty(unit.document.documentElement, 'clientWidth', { value: 1000 });
    board.getBoundingClientRect = () => ({ left: 100, top: 100, right: 600 });
    handle.getBoundingClientRect = () => ({ bottom: 130 });
    let captured = 0;
    handle.setPointerCapture = id => { captured = id; };
    handle.hasPointerCapture = id => captured === id;
    const pointer = (type, x, y, pointerId = 1) => handle.dispatchEvent(new unit.window.PointerEvent(type, {
        clientX: x, clientY: y, pointerId, isPrimary: pointerId === 1, button: 0
    }));
    pointer('pointerdown', 150, 120);
    pointer('pointermove', 250, 200, 2);
    assert.equal(board.style.translate, '');
    pointer('pointermove', 250, 200);
    assert.equal(board.style.translate, '100px 80px');
    pointer('pointermove', 5000, -1000);
    assert.equal(board.style.translate, '400px -100px');
    pointer('lostpointercapture', 0, 0);
    pointer('pointermove', 160, 150);
    assert.equal(board.style.translate, '400px -100px');
});

test('InitializationKeepsEarlyEditsAndDisposalRemovesKeyHandlers', async t => {
    const unit = await editor(t, 'original');
    assert.equal(unit.input.value, 'original');
    unit.app.setUnicodeText('early edit');
    await new Promise(resolve => unit.window.setTimeout(resolve, 75));
    assert.equal(unit.input.value, 'early edit');
    unit.app.dispose();
    assert.equal(unit.app.getUnicodeText(), '');
    unit.type('ka');
    assert.notEqual(unit.menu.style.visibility, 'visible');
});
