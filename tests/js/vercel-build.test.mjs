import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadModule } from './modules.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const installer = path.join(root, 'test-scratch', 'dotnet-install-123.sh');

function build({ platform = 'linux', system = true, local = false, download = 200, publishStatus = 0, publishError } = {}) {
    const commands = [], removed = [], writes = [];
    const run = () => loadModule('scripts/vercel-build.mjs', {
        imports: {
            'node:child_process': { spawnSync(command, args, options) {
                commands.push({ command, args: [...args], options });
                if (args[0] === '--version') return { status: (command === 'dotnet' ? system : local) ? 0 : 1 };
                return command === 'bash' ? { status: 0 } : { status: publishStatus, error: publishError };
            } },
            'node:fs': {
                readFileSync(file) {
                    assert.equal(file, path.join(root, 'global.json'));
                    return JSON.stringify({ sdk: { version: '10.0.404' } });
                },
                rmSync(file, options) { removed.push([file, { ...options }]); },
                writeFileSync(file, bytes) { writes.push([file, bytes.toString()]); }
            },
            'node:os': { tmpdir: () => path.join(root, 'test-scratch') },
            'node:path': path,
            'node:url': { fileURLToPath }
        },
        globals: {
            Buffer,
            process: { platform, pid: 123, env: { EXISTING: 'kept' }, exit(code) { throw new Error(`Process exited with ${code}`); } },
            fetch: async () => new Response('installer', { status: download })
        }
    });
    return { run, commands, removed, writes };
}

test('VercelPublishesReleaseWithTheSdkAlreadyResolvedByDotnet', async () => {
    const unit = build();
    await unit.run();
    assert.equal(unit.commands.length, 2);
    const [probe, publish] = unit.commands;
    assert.deepEqual(probe.args, ['--version']);
    assert.equal(probe.options.cwd, path.resolve(root));
    assert.equal(publish.command, 'dotnet');
    assert.deepEqual(publish.args, ['publish', path.join(root, 'BurglishBlazor', 'BurglishBlazor.csproj'), '--configuration', 'Release', '--output', path.join(root, 'dist'), '--nologo']);
    assert.equal(publish.options.env.EXISTING, 'kept');
    assert.equal(publish.options.env.DOTNET_CLI_TELEMETRY_OPTOUT, '1');
    assert.deepEqual(unit.removed, [[path.join(root, 'dist'), { recursive: true, force: true }]]);
});

test('VercelReusesAnAvailableLocalWindowsSdkInsteadOfDownloading', async () => {
    const unit = build({ platform: 'win32', system: false, local: true });
    await unit.run();
    const local = path.join(root, '.dotnet', 'dotnet.exe');
    assert.deepEqual(unit.commands.map(entry => entry.command), ['dotnet', local, local]);
    assert.deepEqual(unit.writes, []);
});

test('VercelInstallsThePinnedLinuxSdkAndRemovesTheInstaller', async () => {
    const unit = build({ system: false });
    await unit.run();
    const bash = unit.commands.find(entry => entry.command === 'bash');
    assert.deepEqual(bash.args, [installer, '--version', '10.0.404', '--install-dir', path.join(root, '.dotnet'), '--no-path']);
    assert.deepEqual(unit.writes, [[installer, 'installer']]);
    assert.deepEqual(unit.removed[0], [installer, { force: true }]);
    assert.equal(unit.commands.at(-1).command, path.join(root, '.dotnet', 'dotnet'));
});

test('VercelFailsBeforePublishingWhenSdkSetupFails', async () => {
    const linux = build({ system: false, download: 503 });
    await assert.rejects(linux.run(), /HTTP 503/);
    assert.ok(linux.commands.every(entry => entry.args[0] === '--version'));
    assert.deepEqual(linux.removed, [[installer, { force: true }]]);
    const windows = build({ platform: 'win32', system: false });
    await assert.rejects(windows.run(), /Install the .NET SDK 10.0.404/);
    assert.deepEqual(windows.removed, []);
});

test('VercelPropagatesPublishExitCodesAndSpawnErrors', async () => {
    await assert.rejects(build({ publishStatus: 17 }).run(), /exited with 17/);
    await assert.rejects(build({ publishError: new Error('Unable to launch') }).run(), /Unable to launch/);
});
