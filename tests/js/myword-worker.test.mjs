import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { loadModule } from './modules.mjs';

const workerPath = 'BurglishBlazor/wwwroot/js/myword-worker.js';
const sampleWords = 'a\t1\nbc\t1\nab\t10000\nc\t9000\nabc\t10\nx\t5000\nxx\t8000\n';
const samplePhrases = 'a\tb\t0.5\nb\tc\t0.95\nc\td\t0.8\np\tq\t0.6\nq\tr\t0.6\nab\tc\t0.9\n';

async function worker(fetchModel = async name => new Response(gzipSync(name === 'words' ? sampleWords : samplePhrases))) {
    const modelRequests = [];
    let message;
    const self = { postMessage(value) { message = { ...value }; } };
    await loadModule(workerPath, { globals: {
        self, URL, Blob, DecompressionStream, TextDecoderStream,
        fetch(url) {
            const name = url.pathname.split('/').pop().replace('.bin', '');
            modelRequests.push(name);
            return fetchModel(name);
        }
    } });
    return {
        modelRequests,
        async segment(text, mode = 'syllable', options = {}) {
            await self.onmessage({ data: { text, mode, delimiter: '|', alreadySegmented: false, ...options } });
            return message;
        }
    };
}

test('SyllablesKeepStackedConsonantsAndUseCustomDelimiterWithoutFetchingModels', async () => {
    const unit = await worker();
    assert.deepEqual(await unit.segment('မင်္ဂလာ ပါ။', 'syllable', { delimiter: ' / ' }), { output: 'မင်္ဂ / လာ / ပါ / ။' });
    assert.deepEqual(unit.modelRequests, []);
});

test('SyllablesPreserveBlankLinesAndMixedText', async () => {
    const unit = await worker();
    assert.deepEqual(await unit.segment('A9🙂\r\n\rမြန်မာ\n'), { output: 'A|9🙂\n\nမြန်|မာ\n' });
    assert.deepEqual(await unit.segment(''), { output: '' });
});

test('WordDecoderChoosesMostProbableCompletePathAndCachesItsModel', async () => {
    const unit = await worker();
    assert.deepEqual(await unit.segment('a b c\n\nx', 'word'), { output: 'ab|c\n\nx' });
    assert.deepEqual(await unit.segment('xx', 'word'), { output: 'xx' });
    assert.deepEqual(unit.modelRequests, ['words']);
});

test('UnknownWordsRespectTwentyCodePointLimitWithoutSplittingSurrogates', async () => {
    const unit = await worker();
    const emoji = '🙂';
    assert.deepEqual(await unit.segment(emoji.repeat(20), 'word'), { output: emoji.repeat(20) });
    const result = (await unit.segment(emoji.repeat(21), 'word')).output.split('|');
    assert.equal(result.length, 2);
    assert.equal(result.join(''), emoji.repeat(21));
    assert.ok(result.every(word => Array.from(word).length <= 20));
});

test('PhraseDecoderPrioritizesStrongestNonOverlappingPairAndBreaksTiesOnTheLeft', async () => {
    const unit = await worker();
    assert.deepEqual(await unit.segment('a b c d\np\tq r\n\nq', 'phrase', { alreadySegmented: true }), { output: 'a|b_c|d\np_q|r\n\nq' });
    assert.deepEqual(unit.modelRequests, ['phrases']);
});

test('PhraseDecoderSplitsRawInputFirstAndSkipsModelWhenNoPairExists', async () => {
    const unit = await worker();
    assert.deepEqual(await unit.segment('one\n\ntwo', 'phrase', { alreadySegmented: true }), { output: 'one\n\ntwo' });
    assert.deepEqual(unit.modelRequests, []);
    assert.deepEqual(await unit.segment('abc', 'phrase'), { output: 'ab_c' });
    assert.deepEqual(unit.modelRequests, ['words', 'phrases']);
});

test('WorkerReportsModelFailureAndLetsTheNextRequestRetry', async () => {
    let calls = 0;
    const unit = await worker(async () => ++calls === 1
        ? new Response(null, { status: 503 }) : new Response(gzipSync(sampleWords)));
    assert.deepEqual(await unit.segment('abc', 'word'), { error: 'Could not load the myWord words model.' });
    assert.deepEqual(await unit.segment('abc', 'word'), { output: 'ab|c' });
    assert.deepEqual(unit.modelRequests, ['words', 'words']);
});

test('CorruptCompressedModelIsDiscardedBeforeRetry', async () => {
    let calls = 0;
    const unit = await worker(async () => ++calls === 1
        ? new Response('not a gzip stream') : new Response(gzipSync(sampleWords)));
    const failed = await unit.segment('abc', 'word');
    assert.ok(failed.error);
    assert.equal(failed.output, undefined);
    assert.deepEqual(await unit.segment('abc', 'word'), { output: 'ab|c' });
    assert.deepEqual(unit.modelRequests, ['words', 'words']);
});

test('BundledDictionariesSegmentReferenceGreetingAndPhrase', async () => {
    const unit = await worker(async name => new Response(await readFile(new URL(
        `../../BurglishBlazor/wwwroot/myword-data/${name}.bin`, import.meta.url))));
    assert.deepEqual(await unit.segment('မင်္ဂလာပါ', 'word'), { output: 'မင်္ဂလာ|ပါ' });
    assert.deepEqual(await unit.segment('ကော်ဖီ နဲ့ လက်ဖက်ရည်', 'phrase', { alreadySegmented: true }), {
        output: 'ကော်ဖီ_နဲ့|လက်ဖက်ရည်'
    });
});
