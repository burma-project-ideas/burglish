"""Build browser models from a checkout of myWord's MIT-licensed dictionaries."""

import argparse
import ast
import gzip
import io
import math
import shutil
from pathlib import Path


def read_counts(lines):
    for line in lines:
        token, count = line.rstrip("\r\n").rsplit("\t", 1)
        yield token, int(count)


def copy_counts(source, target):
    with source.open("rb") as original, target.open("wb") as compressed:
        with gzip.GzipFile(fileobj=compressed, mode="wb", mtime=0, filename="") as model:
            shutil.copyfileobj(original, model)


def write_phrase_scores(source, target):
    with (source / "unigram-phrase.txt").open(encoding="utf-8") as counts:
        unigram = dict(read_counts(counts))
    log_total = math.log(sum(unigram.values()))
    log_counts = {token: math.log(count) for token, count in unigram.items()}

    # Upstream splits the UTF-8 file by byte count, sometimes inside a character.
    with io.BytesIO() as data:
        for part in sorted(source.glob("bigram-phrase.txt.small.*")):
            with part.open("rb") as stream:
                shutil.copyfileobj(stream, data)
        if not data.tell():
            raise ValueError("Missing myWord phrase bigram dictionary")
        data.seek(0)
        with io.TextIOWrapper(data, encoding="utf-8") as counts, target.open("wb") as compressed:
            with gzip.GzipFile(fileobj=compressed, mode="wb", mtime=0, filename="") as model:
                for pair, count in read_counts(counts):
                    if count < 3:
                        continue
                    left, right = ast.literal_eval(pair)
                    log_pair = math.log(count)
                    score = (log_total + log_pair - log_counts[left] - log_counts[right]) / (log_total - log_pair)
                    if score > 0.1:
                        model.write(f"{left}\t{right}\t{score!r}\n".encode("utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="Path to the myWord checkout")
    upstream = parser.parse_args().upstream
    output = Path(__file__).resolve().parents[1] / "BurglishBlazor" / "wwwroot" / "myword-data"
    output.mkdir(parents=True, exist_ok=True)
    source = upstream / "dict_ver1"
    copy_counts(source / "unigram-word.txt", output / "words.bin")
    write_phrase_scores(source, output / "phrases.bin")
    shutil.copyfile(upstream / "LICENSE", output / "LICENSE.txt")


if __name__ == "__main__":
    main()
