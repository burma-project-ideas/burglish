# Burglish Blazor

A Blazor WebAssembly recreation of the Burglish 1.9 typing test area.

## Run

```powershell
dotnet run --project .\BurglishBlazor\BurglishBlazor.csproj
```

Open the HTTPS URL printed by `dotnet run`, type romanized Burmese in the editor, and choose a suggestion with the mouse, number keys, arrow keys, Space, Tab, or Enter.

Keyboard shortcuts:

- `F2`: toggle the Burglish suggestion menu
- `F8`: toggle the Myanmar typewriter mode
- `Esc`: close the current suggestion menu

The conversion engine is bundled locally, so typing works without calling the original website.

## myWord segmentation

Use the main typing editor as the input for myWord. For pasted Unicode text, choose **Myanmar3** in the editor's output font menu. Opening a UTF-8 `.txt` file loads it into the same editor and selects Myanmar3 automatically. myWord converts the editor text to Unicode when needed.

Below the editor, choose **Syllables**, **Words**, or **Phrases** and pick a delimiter. Accepting a Burglish suggestion with **Enter** updates the result automatically. Use **Segment text** to process pasted or imported text. Phrase mode finds word boundaries first. Select **Text already has spaces between words** to group an already segmented input directly. Copy the result or download it as a text file.

Segmentation runs locally in a web worker. The word and phrase modes load their model assets on first use. These modes use the pretrained myWord dictionaries. Corpus training and custom model building are available in the [upstream myWord CLI](https://github.com/ye-kyaw-thu/myWord/tree/cae7aa9d38c6283356dc2afc599c62416e8107d1).

To regenerate the bundled assets, check out that upstream revision and run `python scripts/build-myword-models.py <path-to-myWord>`.

## Verify

```powershell
dotnet build .\BurglishBlazor.sln
```

Run the Blazor, JavaScript, and model-generation unit tests from the repository root. The JavaScript suite uses Node 24.15 or later in the Node 24 series. The model-generation suite uses Python 3.10 or later.

```powershell
dotnet test .\BurglishBlazor.sln
npm ci --prefix tests/js
npm test --prefix tests/js
python -B -m unittest discover -s tests/python -v
```

## Deploy to Vercel

The repository includes `vercel.json` and a build script for Vercel's Linux build image. Set the Vercel Framework Preset to **Other** and keep the project Root Directory at the repository root. Git deployments will then install the SDK pinned in `global.json`, publish the app, and serve `dist/wwwroot` with a fallback to `index.html` for client-side routes.

See `THIRD-PARTY-NOTICES.md` for attribution to the original Burglish engine.
