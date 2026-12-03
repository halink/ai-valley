import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createWriteStream} from 'node:fs';
import {lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {isIPv4} from 'node:net';
import {basename, extname, join} from 'node:path';
import {Readable, Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {createGzip} from 'node:zlib';

// `npm run pack:source` needs a Git checkout and writes a source-only archive
// and its checksum under output/open-source/. The input is the working tree,
// including eligible untracked files. Files keep their bytes and executable
// bit. Ordering, ownership, timestamps and gzip metadata are normalized.
const root = fileURLToPath(new URL('..', import.meta.url));
const roots = new Set(['src', 'godot-client', 'scripts', 'tools', '.github']);
const sourceFiles = new Set([
  '.env.example', '.gitignore', 'CONTRIBUTING.md', 'LICENSE', 'README.md', 'SECURITY.md',
  'docs/operations.md', 'package-lock.json', 'package.json', 'screenshot.png', 'tsconfig.json', 'tsconfig.server.json',
]);
const sourceTypes = new Set([
  '.cfg', '.css', '.debian', '.gd', '.gdshader', '.gitignore', '.godot', '.html',
  '.import', '.js', '.json', '.md', '.mjs', '.mts', '.noto-serif', '.py', '.sh',
  '.toml', '.ts', '.tscn', '.tres', '.txt', '.uid', '.wenkai', '.yaml', '.yml',
]);
const assetHeaders = new Map([
  ['.otf', Buffer.from('OTTO')], ['.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  ['.ttf', Buffer.from([0, 1, 0, 0])],
]);
const forbiddenParts = new Set(['.git', '.godot', '.ssh', 'node_modules', 'runtime', 'output', 'dist', 'build', 'secrets']);
const forbiddenFile = /^(?:\.env(?:\.|$)|[.]ds_store$|id_(?:rsa|ed25519)(?:\.|$)|[.]npmrc$|credentials(?:\.|$))|\.(?:db|sqlite3?)(?:[-.]|$)|\.(?:bak|dbdump|dump|key|log|p12|pem|pfx|tgz|zip|zst)$|\.tar(?:\.|$)|\.valley-spirit\.json(?:[.]|$)/i;
const credential = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bgh[pousr]_[A-Za-z0-9]{22,}\b|\bgithub_pat_[A-Za-z0-9_]{25,}\b|\bsk-(?:or-v1-|proj-|svcacct-)?[A-Za-z0-9_-]{22,}\b|\bxox[baprs]-[A-Za-z0-9-]{17,}\b|\bAIza[A-Za-z0-9_-]{30,}\b|\beyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/;
const literalCredential = /(?:^|[\s,{;.])["']?(?:api[_-]?key|api[_-]?secret|access[_-]?token|authorization|client[_-]?secret|password|passwd|[A-Z0-9_]+_(?:ACCESS_TOKEN|API_KEY|PASSWORD|SECRET_KEY))["']?\s*[:=]\s*["'](?:Bearer\s+)?([A-Za-z0-9_~.+/=-]{16,})["']/gi;
const environmentCredential = /^\s*(?:export\s+)?[A-Z0-9_]+_(?:ACCESS_TOKEN|API_KEY|PASSWORD|SECRET_KEY)\s*=\s*[A-Za-z0-9_~.+/=-]{16,}(?:\s|$)/;
const ipLiteral = /(?<![\w.])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![\w.])/g;
const localDirectory = /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)([A-Za-z0-9._-]+)(?=[/\\])|\/root\/\.ssh(?:\/|\b)|\/(?:opt|srv|var\/(?:lib|www)|mnt|data)\/[A-Za-z0-9./_-]*\b(?:ai[-_]valley|multifarious)\b/gi;
const endpoint = /https?:\/\/([^\s`<>"'\])，；]+)(?=[\s`<>"'\])，；]|$)/gi;
const placeholders = /^(?:user|username|your[-_]?user(?:name)?|your[-_]?name|example|developer)$/i;
const archiveName = 'ai-valley-source.tar.gz';

function pathParts(path) {
  const parts = path.split('/');
  if (/[\\:\x00-\x1f\x7f]/.test(path) || parts.some(part => part === '' || part === '.' || part === '..')) {
    throw new Error('Git listed an unsafe source path.');
  }
  return parts;
}

function isAllowedPath(path, parts) {
  return sourceFiles.has(path) || (parts.length > 1 && roots.has(parts[0]));
}

function validatePath(path, parts) {
  if (path !== '.env.example' && parts.some(part => forbiddenParts.has(part.toLowerCase()) || forbiddenFile.test(part))) {
    throw new Error(`${path}: private, generated or credential file path.`);
  }
  const type = extname(path).toLowerCase();
  if (!sourceFiles.has(path) && !sourceTypes.has(type) && !assetHeaders.has(type) && basename(path) !== 'LICENSE') {
    throw new Error(`${path}: file type is outside the source allowlist.`);
  }
}

function documentedIp(ip) {
  return ip.startsWith('127.') || ip.startsWith('192.0.2.') || ip.startsWith('198.51.100.') ||
    ip.startsWith('203.0.113.') || ip === '0.0.0.0';
}

function documentedHost(host) {
  return host === 'localhost' || host === '[::1]' || host.endsWith('.localhost') ||
    /(?:^|\.)(?:example\.(?:com|net|org)|example|invalid|test)$/.test(host) ||
    /^(?:your[-_.]?(?:domain|host)|server[-_.]?host)(?:[.:]|$)/i.test(host) ||
    documentedIp(host) || /[${}]/.test(host);
}

function isolatedExample(path, value) {
  // Only the fixed fake bearer in the network-disabled SiliconFlow fixture is exempt.
  return path === 'src/server/acceptance-siliconflow-http.ts' &&
    createHash('sha256').update(value).digest('hex') === 'df061c081ec116af5d7249255d49f10da158e5f80f81a3d41f406a0f31fb20b8';
}

function findSensitiveText(path, line) {
  if (credential.test(line) || environmentCredential.test(line) ||
      Array.from(line.matchAll(literalCredential)).some(match => !isolatedExample(path, match[1]))) {
    return 'possible credential literal';
  }
  if (Array.from(line.matchAll(localDirectory)).some(([, user]) => !user || !placeholders.test(user))) {
    return 'absolute machine-specific directory';
  }
  if (Array.from(line.matchAll(ipLiteral)).some(([ip]) => isIPv4(ip) && !documentedIp(ip))) {
    return 'non-example IP address';
  }
  for (const [, address] of line.matchAll(endpoint)) {
    let url;
    try { url = new URL('https://' + address); } catch { continue; }
    if (url.password) return 'credential embedded in URL';
    if (/^\/(?:ai-valley|ai-town)(?:\/|$)/.test(url.pathname) && !documentedHost(url.hostname)) {
      return 'non-example valley deployment URL';
    }
  }
  return undefined;
}

function validateContent(path, bytes) {
  if (bytes.subarray(0, 16).equals(Buffer.from('SQLite format 3\0'))) {
    throw new Error(`${path}: SQLite database.`);
  }
  const type = extname(path).toLowerCase();
  const header = assetHeaders.get(type);
  if (header) {
    if (!bytes.subarray(0, header.length).equals(header)) throw new Error(`${path}: asset content does not match its file type.`);
    if (credential.test(bytes.toString('latin1'))) throw new Error(`${path}: possible credential in asset.`);
    return;
  }
  let text;
  try { text = new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
  catch { throw new Error(`${path}: expected UTF-8 source content.`); }
  if (text.includes('\0')) throw new Error(`${path}: unexpected binary data.`);
  if (type === '.json' && /"residents"\s*:\s*\[/.test(text) && /"map"\s*:\s*\{/.test(text) && /"minute"\s*:\s*\d+/.test(text)) {
    throw new Error(`${path}: world save or snapshot.`);
  }
  const lines = text.split('\n');
  for (let n = 0; n < lines.length; n++) {
    const reason = findSensitiveText(path, lines[n]);
    if (reason) throw new Error(`${path}:${n + 1}: ${reason}.`);
  }
}

async function regularSource(parts) {
  let current = root;
  for (let index = 0; index < parts.length; index++) {
    current = join(current, parts[index]);
    const info = await lstat(current).catch(error => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    });
    if (!info) return undefined; // A tracked file can have been deleted in this worktree.
    if (info.isSymbolicLink()) throw new Error(`${parts.join('/')}: symbolic links are excluded.`);
    if (index === parts.length - 1 && info.isFile()) return {path: current, mode: info.mode & 0o111 ? 0o755 : 0o644};
    if (index === parts.length - 1 || !info.isDirectory()) throw new Error(`${parts.join('/')}: expected a regular file.`);
  }
}

function tarHeader(path, size, mode) {
  const header = Buffer.alloc(512);
  const slash = path.lastIndexOf('/');
  const [prefix, name] = Buffer.byteLength(path) <= 100 ? ['', path] : [path.slice(0, slash), path.slice(slash + 1)];
  if (Buffer.byteLength(name) > 100 || Buffer.byteLength(prefix) > 155 || size >= 8 ** 11) {
    throw new Error(`${path}: exceeds the portable tar field sizes.`);
  }
  const number = (value, offset, width) => header.write(value.toString(8).padStart(width - 1, '0'), offset, width - 1, 'ascii');
  header.write(name, 0, 100);
  number(mode, 100, 8);
  number(0, 108, 8); // Owner and group IDs.
  number(0, 116, 8);
  number(size, 124, 12);
  number(0, 136, 12); // Epoch timestamp.
  header.fill(32, 148, 156);
  header.write('0', 156);
  header.write('ustar\0' + '00', 257);
  header.write(prefix, 345, 155);
  number(header.reduce((sum, byte) => sum + byte, 0), 148, 7);
  return header;
}

async function* sourceEntries(paths) {
  for (const path of paths) {
    const parts = pathParts(path);
    if (!isAllowedPath(path, parts)) continue;
    const input = await regularSource(parts);
    if (!input) continue;
    validatePath(path, parts);
    const bytes = await readFile(input.path);
    validateContent(path, bytes);
    yield tarHeader(`ai-valley/${path}`, bytes.length, input.mode);
    yield bytes;
    const padding = (512 - bytes.length % 512) % 512;
    if (padding) yield Buffer.alloc(padding);
  }
  yield Buffer.alloc(1024);
}

async function outputDirectory() {
  let directory = root;
  for (const part of ['output', 'open-source']) {
    directory = join(directory, part);
    await mkdir(directory).catch(error => { if (error.code !== 'EEXIST') throw error; });
    if (!(await lstat(directory)).isDirectory()) throw new Error(`${part}: expected a real output directory.`);
  }
  return directory;
}

async function main() {
  const names = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root, maxBuffer: 16 * 1024 * 1024, env: {...process.env, GIT_OPTIONAL_LOCKS: '0'},
  });
  const paths = [...new Set(new TextDecoder('utf-8', {fatal: true}).decode(names).split('\0').filter(Boolean))].sort();
  if (!paths.includes('package.json')) throw new Error('Run this command from the project Git checkout.');
  const output = await outputDirectory();
  const temporary = await mkdtemp(join(output, '.source-'));
  const archive = join(temporary, archiveName);
  const hash = createHash('sha256');
  const digest = new Transform({transform(chunk, _encoding, callback) {
    hash.update(chunk);
    callback(null, chunk);
  }});
  try {
    await pipeline(Readable.from(sourceEntries(paths)), createGzip({level: 9}), digest, createWriteStream(archive, {mode: 0o644}));
    const checksums = archive + '.sha256';
    await writeFile(checksums, `${hash.digest('hex')}  ${archiveName}\n`, {mode: 0o644});
    await rename(archive, join(output, archiveName));
    await rename(checksums, join(output, archiveName + '.sha256'));
    console.log(`Source bundle: output/open-source/${archiveName}`);
    console.log(`SHA-256: output/open-source/${archiveName}.sha256`);
  } finally {
    await rm(temporary, {recursive: true, force: true});
  }
}

main().catch(error => {
  process.exitCode = 1;
  console.error(`Source bundle rejected: ${error.message}`);
});
