import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { packager } from '@electron/packager';
import game from './game/package.json' with { type: 'json' };
import scenes from './game/scenes.json' with { type: 'json' };

if (process.platform !== 'darwin') throw new Error('Build the Mac app on macOS.');
const root = path.resolve(import.meta.dirname, '../..');
const dist = path.join(root, 'dist');
const output = path.join(dist, 'macos', game.productName + '.app');
const temp = await mkdtemp(path.join(dist, '.tank-mac-'));

function buildIcon() {
    const folder = path.join(temp, 'Tank.iconset');
    const square = path.join(temp, 'tank.png');
    const icon = path.join(temp, 'Tank.icns');
    mkdirSync(folder);
    execFileSync('sips', ['-s', 'format', 'png', '-c', '945', '945',
        path.join(root, 'runtime/bocage/bocage-sherman.webp'), '--out', square]);
    for (const size of [16, 32, 128, 256, 512]) {
        for (const scale of [1, 2]) {
            const pixels = String(size * scale);
            const filename = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
            execFileSync('sips', ['-z', pixels, pixels, square, '--out', path.join(folder, filename)]);
        }
    }
    execFileSync('iconutil', ['-c', 'icns', folder, '-o', icon]);
    return icon;
}

try {
    const source = path.join(temp, 'game');
    await cp(path.join(import.meta.dirname, 'game'), source, { recursive: true });
    await mkdir(path.join(source, 'pages'));
    for (const page of Object.keys(scenes)) await cp(path.join(dist, page), path.join(source, 'pages', page));
    const [folder] = await packager({
        dir: source, out: path.join(temp, 'output'), name: game.productName,
        platform: 'darwin', arch: process.arch, electronVersion: '45.7.0',
        download: { checksums: {
            'electron-v45.7.0-darwin-arm64.zip': '6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3',
            'electron-v45.7.0-darwin-x64.zip': '1c1610dd4f2176690ad8b89a4db62f1beef155c05db372bd5c5c4493f5bc3091',
        } },
        icon: buildIcon(), appBundleId: 'io.github.animagus32.orchard-defense',
        appCategoryType: 'public.app-category.games', asar: true, prune: false,
        afterExtract: [async ({ buildPath }) => {
            const notices = path.join(buildPath, 'Electron.app/Contents/Resources/licenses');
            await mkdir(notices);
            for (const name of ['LICENSE', 'LICENSES.chromium.html']) {
                await cp(path.join(buildPath, name), path.join(notices, name));
            }
        }],
        osxSign: {
            identity: '-', identityValidation: false, preAutoEntitlements: false, continueOnError: false,
            // An ad-hoc signature has no Team ID for matching the Chromium frameworks.
            optionsForFile: () => ({ entitlements: [
                'com.apple.security.cs.allow-jit', 'com.apple.security.cs.disable-library-validation',
            ], timestamp: 'none' }),
        },
    });
    const built = path.join(folder, path.basename(output));
    execFileSync('codesign', ['--verify', '--deep', '--strict', built]);
    execFileSync(path.join(built, 'Contents/MacOS', game.productName), ['-p', 'process.versions.electron'],
        { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    await mkdir(path.dirname(output), { recursive: true });
    const backup = path.join(temp, 'previous.app');
    if (existsSync(output)) await rename(output, backup);
    try {
        await rename(built, output);
    } catch (error) {
        if (existsSync(backup)) await rename(backup, output);
        throw error;
    }
    console.log(output);
} finally {
    await rm(temp, { recursive: true, force: true });
}
