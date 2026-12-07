// Segmentation adapted from myWord 1.0, Copyright (c) 2021 Ye Kyaw Thu (MIT).
// The upstream notice is available at ../myword-data/LICENSE.txt.
const syllableBoundary = /(?=(?<!္)[က-အ](?![်္])|[a-zA-Z0-9ဣဤဥဦဧဩဪဿ၌၍၏၀-၉၊။\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e\s])/u;
const cachedModels = new Map();
let wordScores;

async function* modelRows(name) {
    let data = cachedModels.get(name);
    if (!data) {
        const url = new URL(`../myword-data/${name}.bin`, import.meta.url);
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Could not load the myWord ${name} model.`);
        }
        data = await response.arrayBuffer();
        cachedModels.set(name, data);
    }

    const stream = new Blob([data]).stream()
        .pipeThrough(new DecompressionStream("gzip"))
        .pipeThrough(new TextDecoderStream());
    const reader = stream.getReader();
    let remainder = "";
    try {
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
            const rows = (remainder + chunk.value).split("\n");
            remainder = rows.pop();
            yield* rows;
        }
        if (remainder) {
            yield remainder;
        }
    } finally {
        await reader.cancel();
        reader.releaseLock();
    }
}

async function loadWordScores() {
    if (wordScores) {
        return wordScores;
    }

    const scores = new Map();
    for await (const row of modelRows("words")) {
        const tab = row.lastIndexOf("\t");
        scores.set(row.slice(0, tab), Math.log10(Number(row.slice(tab + 1)) / 102490));
    }
    wordScores = scores;
    return scores;
}

function segmentWords(line, scores) {
    const characters = Array.from(line.trim().replaceAll(" ", ""));
    const best = new Float64Array(characters.length + 1);
    const next = new Uint32Array(characters.length);

    // The distributed bigrams use tuple keys and the CLI looks up string keys.
    // Its Viterbi decoder therefore uses the unigram backoff for this release.
    for (let start = characters.length - 1; start >= 0; start--) {
        best[start] = -Infinity;
        let word = "";
        for (let end = start; end < Math.min(start + 20, characters.length); end++) {
            word += characters[end];
            const length = end - start + 1;
            const score = (scores.get(word) ?? Math.log10(10 / (102490 * 10 ** length))) + best[end + 1];
            if (score >= best[start]) {
                best[start] = score;
                next[start] = end + 1;
            }
        }
    }

    const words = [];
    for (let start = 0; start < characters.length; start = next[start]) {
        words.push(characters.slice(start, next[start]).join(""));
    }
    return words;
}

async function loadPhraseScores(lines) {
    const pairs = new Set();
    for (const words of lines) {
        for (let index = 0; index + 1 < words.length; index++) {
            pairs.add(`${words[index]}\t${words[index + 1]}`);
        }
    }

    const scores = new Map();
    if (!pairs.size) {
        return scores;
    }
    // Keep only entries that occur in the input, even when the dictionary is large.
    for await (const row of modelRows("phrases")) {
        const lastTab = row.lastIndexOf("\t");
        const pair = row.slice(0, lastTab);
        if (pairs.has(pair)) {
            scores.set(pair, Number(row.slice(lastTab + 1)));
            if (scores.size === pairs.size) {
                break;
            }
        }
    }
    return scores;
}

function joinPhrases(words, scores) {
    const candidates = [];
    for (let index = 0; index + 1 < words.length; index++) {
        const score = scores.get(`${words[index]}\t${words[index + 1]}`);
        if (score !== undefined) {
            candidates.push({ index, score });
        }
    }
    candidates.sort((left, right) => right.score - left.score || left.index - right.index);

    const occupied = new Uint8Array(words.length);
    for (const { index } of candidates) {
        if (!occupied[index] && !occupied[index + 1]) {
            occupied[index] = 1;
            occupied[index + 1] = 2;
        }
    }

    const phrases = [];
    for (let index = 0; index < words.length; index++) {
        const word = words[index];
        if (occupied[index] === 1) {
            phrases.push(`${word}_${words[++index]}`);
        } else {
            phrases.push(word);
        }
    }
    return phrases;
}

async function segment({ text, mode, delimiter, alreadySegmented }) {
    const lines = text.split(/\r\n|\n|\r/);
    if (mode === "syllable") {
        return lines.map(line => line.trim().replaceAll(" ", "").split(syllableBoundary).join(delimiter)).join("\n");
    }

    const useExistingWords = mode === "phrase" && alreadySegmented;
    const scores = useExistingWords ? null : await loadWordScores();
    const words = lines.map(line => useExistingWords
        ? line.trim().split(/\s+/u).filter(Boolean)
        : segmentWords(line, scores));
    if (mode === "word") {
        return words.map(line => line.join(delimiter)).join("\n");
    }

    const phraseScores = await loadPhraseScores(words);
    return words.map(line => joinPhrases(line, phraseScores).join(delimiter)).join("\n");
}

self.onmessage = async ({ data }) => {
    try {
        self.postMessage({ output: await segment(data) });
    } catch (error) {
        cachedModels.clear();
        self.postMessage({ error: error?.message || "myWord could not read the segmentation model." });
    }
};
