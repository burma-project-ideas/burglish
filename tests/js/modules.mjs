import { readFile } from 'node:fs/promises';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';

const root = new URL('../../', import.meta.url);

export async function loadModule(path, { context = createContext(), globals = {}, imports = {}, assetPaths = {} } = {}) {
    Object.assign(context, globals);
    const entryUrl = new URL(path, root);

    async function readModule(url) {
        return new SourceTextModule(await readFile(url, 'utf8'), {
            context,
            identifier: url.href,
            initializeImportMeta(meta) { meta.url = url.href; }
        });
    }

    const entry = await readModule(entryUrl);
    await entry.link(async (specifier, owner) => {
        if (Object.hasOwn(assetPaths, specifier)) {
            return readModule(new URL(assetPaths[specifier], root));
        }
        if (specifier.startsWith('.')) {
            return readModule(new URL(specifier, owner.identifier));
        }
        if (!Object.hasOwn(imports, specifier)) {
            throw new Error(`Unconfigured test import ${specifier}`);
        }
        const values = imports[specifier];
        return new SyntheticModule(Object.keys(values), function () {
            for (const [name, value] of Object.entries(values)) this.setExport(name, value);
        }, { context });
    });
    await entry.evaluate();
    return entry.namespace;
}
