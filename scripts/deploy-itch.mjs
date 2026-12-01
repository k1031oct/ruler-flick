import { execSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

/**
 * .env ファイルが存在すれば読み込み、未設定の環境変数へ注入する（秘密鍵直書き防止）
 */
function loadDotEnv() {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

/**
 * PATH 上の butler を探し、未導入かつ Windows の場合は .tools/butler/ へ公式バイナリを自動取得する
 */
function resolveButlerBinary() {
  const envBin = process.env.BUTLER_BIN || 'butler';
  const check = spawnSync(envBin, ['-V'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (!check.error && check.status === 0) {
    return envBin;
  }

  if (process.platform === 'win32') {
    const localButlerDir = path.join(rootDir, '.tools', 'butler');
    const localButlerExe = path.join(localButlerDir, 'butler.exe');
    if (fs.existsSync(localButlerExe)) {
      return localButlerExe;
    }

    console.log('[INFO] butler CLI を .tools/butler/ へ自動ダウンロードしています...');
    fs.mkdirSync(localButlerDir, { recursive: true });
    const zipPath = path.join(localButlerDir, 'butler.zip');
    execSync(
      `powershell -NoProfile -Command "Invoke-WebRequest -Uri 'https://broth.itch.zone/butler/windows-amd64/LATEST/archive/default' -OutFile '${zipPath}'; Expand-Archive -Path '${zipPath}' -DestinationPath '${localButlerDir}' -Force; Remove-Item '${zipPath}' -Force"`,
      { stdio: 'inherit' }
    );
    if (fs.existsSync(localButlerExe)) {
      return localButlerExe;
    }
  }

  console.error('[ERROR] itch.io CLI `butler` が利用できません。');
  process.exit(1);
}

function main() {
  loadDotEnv();

  const apiKey = process.env.BUTLER_API_KEY;
  const itchUser = process.env.ITCH_USER;
  const itchGame = process.env.ITCH_GAME || 'ruler-flick';
  const itchChannel = process.env.ITCH_CHANNEL || 'win-64';

  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const distWinDir = path.join(rootDir, 'dist', 'win-64');
  const exePath = path.join(distWinDir, 'RulerFlick.exe');

  if (!fs.existsSync(exePath)) {
    console.error('[ERROR] dist/win-64/RulerFlick.exe が見つかりません。先に `npm run build:win` を実行してください。');
    process.exit(1);
  }

  if (!apiKey || !itchUser) {
    console.error('[ERROR] 環境変数 BUTLER_API_KEY または ITCH_USER が未設定です。');
    console.error(' -> ルートディレクトリの `.env` ファイルに設定してから `npm run deploy` を実行してください。');
    process.exit(1);
  }

  const butlerCmd = resolveButlerBinary();
  const target = `${itchUser}/${itchGame}:${itchChannel}`;
  console.log(`Pushing ${distWinDir} to itch.io target [${target}] (version ${pkg.version})...`);

  const pushRes = spawnSync(
    butlerCmd,
    ['push', distWinDir, target, '--userversion', pkg.version],
    {
      cwd: rootDir,
      stdio: 'inherit',
      env: { ...process.env, BUTLER_API_KEY: apiKey }
    }
  );

  if (pushRes.status !== 0) {
    console.error('[ERROR] butler push に失敗しました。itch.io 上で対象プロジェクトページが作成済みか確認してください。');
    process.exit(pushRes.status ?? 1);
  }

  console.log(`\nSuccessfully deployed to https://${itchUser}.itch.io/${itchGame} (${itchChannel})!`);
}

main();
