import gzip
import importlib.util
import math
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "build-myword-models.py"
SPEC = importlib.util.spec_from_file_location("build_myword_models", SCRIPT)
MODELS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODELS)


class BuildMyWordModelsTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)

    def make_phrase_dictionary(self, source):
        source.mkdir(parents=True)
        (source / "unigram-phrase.txt").write_text("က\t10\nခ\t10\nဂ\t40\nဃ\t40\n", encoding="utf-8")

    def test_read_counts_keeps_unicode_symbols_and_accepts_both_line_endings(self):
        rows = ["မင်္ဂလာ\t12\r\n", "(`quoted`)\t2\n", "။\t0"]
        self.assertEqual(list(MODELS.read_counts(rows)), [("မင်္ဂလာ", 12), ("(`quoted`)", 2), ("။", 0)])

    def test_read_counts_rejects_missing_and_non_numeric_values(self):
        for label, row in [("missing field", "word"), ("noninteger count", "word\t1.2")]:
            with self.subTest(label=label), self.assertRaises(ValueError):
                list(MODELS.read_counts([row]))

    def test_copy_counts_is_reproducible_and_preserves_exact_bytes(self):
        source = self.root / "unigram.txt"
        payload = "မင်္ဂလာ\t12\r\nပါ\t2\n".encode()
        source.write_bytes(payload)
        first = self.root / "first.bin"
        second = self.root / "second.bin"
        MODELS.copy_counts(source, first)
        MODELS.copy_counts(source, second)
        self.assertEqual(first.read_bytes(), second.read_bytes())
        self.assertEqual(gzip.decompress(first.read_bytes()), payload)

    def test_phrase_model_reassembles_split_utf8_and_filters_by_frequency_and_score(self):
        source = self.root / "dict"
        self.make_phrase_dictionary(source)
        data = "('က', 'ခ')\t3\n('ခ', 'က')\t2\n('ဂ', 'ဃ')\t3\n".encode()
        (source / "bigram-phrase.txt.small.ab").write_bytes(data[3:])
        (source / "bigram-phrase.txt.small.aa").write_bytes(data[:3])
        output = self.root / "phrases.bin"
        MODELS.write_phrase_scores(source, output)
        with gzip.open(output, "rt", encoding="utf-8") as stream:
            rows = stream.read().splitlines()
        self.assertEqual(len(rows), 1)
        left, right, score = rows[0].split("\t")
        self.assertEqual((left, right), ("က", "ခ"))
        self.assertAlmostEqual(float(score), math.log(3) / math.log(100 / 3))

    def test_phrase_model_requires_bigram_parts_before_creating_output(self):
        source = self.root / "dict"
        self.make_phrase_dictionary(source)
        output = self.root / "phrases.bin"
        with self.assertRaisesRegex(ValueError, "Missing myWord phrase bigram dictionary"):
            MODELS.write_phrase_scores(source, output)
        self.assertFalse(output.exists())

    def test_cli_generates_both_browser_models_and_copies_the_license(self):
        upstream = self.root / "upstream"
        source = upstream / "dict_ver1"
        self.make_phrase_dictionary(source)
        word_payload = "က\t10\n".encode()
        (source / "unigram-word.txt").write_bytes(word_payload)
        (source / "bigram-phrase.txt.small.aa").write_text("('က', 'ခ')\t3\n", encoding="utf-8")
        (upstream / "LICENSE").write_bytes(b"Sample MIT license\n")
        fake_script = self.root / "scripts" / SCRIPT.name
        with patch.object(MODELS, "__file__", str(fake_script)), patch.object(sys, "argv", [SCRIPT.name, str(upstream)]):
            MODELS.main()
        output = self.root / "BurglishBlazor" / "wwwroot" / "myword-data"
        self.assertEqual({entry.name for entry in output.iterdir()}, {"words.bin", "phrases.bin", "LICENSE.txt"})
        self.assertEqual(gzip.decompress((output / "words.bin").read_bytes()), word_payload)
        self.assertTrue(gzip.decompress((output / "phrases.bin").read_bytes()).startswith("က\tခ\t".encode()))
        self.assertEqual((output / "LICENSE.txt").read_bytes(), b"Sample MIT license\n")
