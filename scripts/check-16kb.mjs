// Checks that every 64-bit native library in an AAB or APK has 16 KB-aligned LOAD segments.
// Usage: node scripts/check-16kb.mjs [path/to/app.aab|app.apk]
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DEFAULT_ARCHIVE = 'android/app/build/outputs/bundle/release/app-release.aab';
const PAGE_SIZE = 16384;
const PT_LOAD = 1;
// The 16 KB requirement applies only to 64-bit ABIs.
const ABIS_64 = ['arm64-v8a', 'x86_64'];

/**
 * Reads the p_align of every PT_LOAD segment of an ELF64 file.
 * @param {Uint8Array} bytes
 * @returns {number[]}
 */
export function loadSegmentAlignments(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 64 || view.getUint32(0) !== 0x7f454c46) {
    throw new Error('Not an ELF file');
  }
  if (bytes[4] !== 2) {
    throw new Error('Not a 64-bit ELF file');
  }
  const le = bytes[5] === 1;
  const phoff = Number(view.getBigUint64(0x20, le));
  const phentsize = view.getUint16(0x36, le);
  const phnum = view.getUint16(0x38, le);
  if (phoff + phentsize * phnum > bytes.length) {
    throw new Error('ELF program headers run past the end of the file');
  }
  const alignments = [];
  for (let i = 0; i < phnum; i++) {
    const header = phoff + i * phentsize;
    if (view.getUint32(header, le) === PT_LOAD) {
      alignments.push(Number(view.getBigUint64(header + 48, le)));
    }
  }
  return alignments;
}

/**
 * True when every PT_LOAD segment is aligned to at least 16 KB.
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
export function isAligned16k(bytes) {
  return loadSegmentAlignments(bytes).every((align) => align >= PAGE_SIZE);
}

/**
 * @param {string} archive
 * @returns {number} the exit code
 */
function checkArchive(archive) {
  let libDir;
  if (archive.endsWith('.aab')) {
    libDir = 'base/lib/';
  } else if (archive.endsWith('.apk')) {
    libDir = 'lib/';
  } else {
    console.error(`${archive} is not an .aab or .apk file.`);
    return 1;
  }
  if (!existsSync(archive)) {
    console.error(`${archive} does not exist.`);
    return 1;
  }

  const entries = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8', maxBuffer: 64 << 20 })
    .split('\n')
    .filter((entry) =>
      ABIS_64.some((abi) => entry.startsWith(`${libDir}${abi}/`) && entry.endsWith('.so')),
    );
  if (entries.length === 0) {
    console.log(`No 64-bit native libraries in ${archive}.`);
    return 0;
  }

  let failed = 0;
  for (const entry of entries) {
    const bytes = execFileSync('unzip', ['-p', archive, entry], { maxBuffer: 1 << 30 });
    const minAlign = Math.min(...loadSegmentAlignments(bytes));
    const pass = isAligned16k(bytes);
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${entry} (min LOAD p_align 0x${minAlign.toString(16)})`);
  }
  console.log(
    `${entries.length - failed} of ${entries.length} 64-bit libraries are 16 KB aligned.`,
  );
  return failed > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = checkArchive(process.argv[2] ?? DEFAULT_ARCHIVE);
}
