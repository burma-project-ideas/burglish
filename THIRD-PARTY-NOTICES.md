# Third-party notices

This project includes a local snapshot of the Burglish 1.9.12.090705 browser conversion engine and the Zawgyi-One font used by the reference page.

- Reference page: https://burglish.my-mm.org/latest/trunk/web/testarea.htm
- Original project credit shown on that page: Burglish.com / Soe Min .NET
- Snapshot date: 2026-08-12

The engine is kept in `BurglishBlazor/wwwroot/js/burglish-engine.js`; its integration and user interface are implemented by this Blazor project.

## myWord

The myWord browser worker adapts the Unicode syllable rules, word decoding, and phrase joining from [myWord 1.0 by Ye Kyaw Thu](https://github.com/ye-kyaw-thu/myWord/tree/cae7aa9d38c6283356dc2afc599c62416e8107d1). The models in `BurglishBlazor/wwwroot/myword-data` are generated from its `dict_ver1` text dictionaries. Word segmentation follows the published CLI's unigram backoff behavior. Phrase scores use the upstream defaults of minimum frequency 3 and NPMI greater than 0.1.

Copyright (c) 2021 Ye Kyaw Thu. The [MIT license](BurglishBlazor/wwwroot/myword-data/LICENSE.txt) is included with the browser assets.
