import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadModule } from './modules.mjs';

async function bridge() {
    const workers = [];
    const optionsSent = [];
    const clipboard = [];
    const downloads = [];
    const blobs = [];
    const revoked = [];
    const timers = [];
    class FakeWorker {
        constructor(url, options) {
            this.url = url.pathname;
            this.type = options.type;
            workers.push(this);
        }
        postMessage(options) { optionsSent.push(options); }
        terminate() { this.terminated = true; }
    }
    class FakeUrl extends URL {
        static createObjectURL(blob) { blobs.push(blob); return 'blob:myword-test'; }
        static revokeObjectURL(url) { revoked.push(url); }
    }
    const navigator = { clipboard: { writeText(text) { clipboard.push(text); return Promise.resolve(); } } };
    const app = await loadModule('BurglishBlazor/Pages/MyWord.razor.js', { globals: {
        Worker: FakeWorker, URL: FakeUrl, Blob, navigator,
        document: { createElement(tag) {
            assert.equal(tag, 'a');
            return { click() { downloads.push({ url: this.href, name: this.download }); } };
        } },
        setTimeout(callback) { timers.push(callback); }
    } });
    return { app, workers, optionsSent, clipboard, navigator, downloads, blobs, revoked, timers };
}

test('BridgeSendsOptionsToOneWorkerAndResolvesOutput', async () => {
    const unit = await bridge();
    const options = { mode: 'word', text: 'မင်္ဂလာပါ', delimiter: '|' };
    const first = unit.app.segment(options);
    assert.ok(unit.workers[0].url.endsWith('/js/myword-worker.js'));
    assert.equal(unit.workers[0].type, 'module');
    assert.equal(unit.optionsSent[0], options);
    assert.throws(() => unit.app.segment(options), /already segmenting/);
    unit.workers[0].onmessage({ data: { output: 'မင်္ဂလာ|ပါ' } });
    assert.equal(await first, 'မင်္ဂလာ|ပါ');
    const second = unit.app.segment(options);
    unit.workers[0].onmessage({ data: { output: '' } });
    assert.equal(await second, '');
    assert.equal(unit.workers.length, 1);
});

test('ReportedWorkerFailureRejectsRequestAndKeepsWorkerForRetry', async () => {
    const unit = await bridge();
    const failed = unit.app.segment({});
    unit.workers[0].onmessage({ data: { error: 'Dictionary unavailable' } });
    await assert.rejects(failed, /Dictionary unavailable/);
    const blankError = unit.app.segment({});
    unit.workers[0].onmessage({ data: { error: '' } });
    await assert.rejects(blankError, /failed to segment text/);
    const next = unit.app.segment({});
    unit.workers[0].onmessage({ data: { output: 'ok' } });
    assert.equal(await next, 'ok');
    assert.equal(unit.workers.length, 1);
});

test('WorkerCrashAndDisposalRejectPendingRequestsAndReleaseWorkers', async () => {
    const unit = await bridge();
    const crash = unit.app.segment({});
    unit.workers[0].onerror({ message: 'Failed worker' });
    await assert.rejects(crash, /Failed worker/);
    assert.equal(unit.workers[0].terminated, true);
    const pending = unit.app.segment({});
    unit.app.dispose();
    await assert.rejects(pending, /was closed/);
    assert.equal(unit.workers[1].terminated, true);
    assert.doesNotThrow(() => unit.app.dispose());
});

test('ClipboardAndDownloadPreserveUnicodeAndReleaseObjectUrl', async () => {
    const unit = await bridge();
    const text = 'မင်္ဂလာ\nပါ';
    await unit.app.copy(text);
    assert.deepEqual(unit.clipboard, [text]);
    unit.app.download(text, 'myword-word.txt');
    assert.deepEqual(unit.downloads, [{ url: 'blob:myword-test', name: 'myword-word.txt' }]);
    assert.equal(await unit.blobs[0].text(), text);
    assert.equal(unit.blobs[0].type, 'text/plain;charset=utf-8');
    assert.deepEqual(unit.revoked, []);
    unit.timers[0]();
    assert.deepEqual(unit.revoked, ['blob:myword-test']);
});

test('ClipboardReportsUnavailableApiAndPermissionDenial', async () => {
    const unit = await bridge();
    unit.navigator.clipboard.writeText = () => Promise.reject(new Error('Permission denied'));
    await assert.rejects(unit.app.copy('text'), /Permission denied/);
    delete unit.navigator.clipboard;
    assert.throws(() => unit.app.copy('text'), /Clipboard unavailable/);
});
