import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

function walkFiles(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, result);
    } else if (/\.(ts|tsx|astro|js|mjs)$/.test(entry.name)) {
      result.push(full);
    }
  }
  return result;
}

const failures = [];

// 1. Clean Architecture Dependency Rule: src/core/ must not import Astro, Supabase, pages, or infrastructure
const coreDir = path.join(SRC_DIR, 'core');
if (fs.existsSync(coreDir)) {
  const coreFiles = walkFiles(coreDir);
  const forbiddenImportRe =
    /from\s+['"]([^'"]*(?:@supabase|astro:|\/infrastructure\/|\/pages\/|\/components\/|\/layouts\/)[^'"]*)['"]/;
  for (const file of coreFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const match = content.match(forbiddenImportRe);
    if (match) {
      failures.push(
        `Clean Architecture violation in ${path.relative(ROOT, file)}: forbidden import "${match[1]}"`,
      );
    }
  }
}

// 2. Mobile 6.1-inch Tap Target Compliance: no min-h-[20px..43px] anywhere in src/
const underMinHeightRe = /min-h-\[(2[0-9]|3[0-9]|4[0-3])px\]/g;
for (const file of walkFiles(SRC_DIR)) {
  const content = fs.readFileSync(file, 'utf8');
  const matches = content.match(underMinHeightRe);
  if (matches) {
    failures.push(
      `Tap target below 44px in ${path.relative(ROOT, file)}: ${matches.join(', ')}`,
    );
  }
}

// 3. Dynamic Table Compliance: all 6 paginated pages must reuse SortableTh, DataTableToolbar, and PaginationNav
const paginatedPages = [
  'src/pages/admin/rumah.astro',
  'src/pages/admin/warga.astro',
  'src/pages/admin/tagihan.astro',
  'src/pages/admin/audit-log.astro',
  'src/pages/admin/riwayat.astro',
  'src/pages/riwayat.astro',
];

for (const rel of paginatedPages) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    failures.push(`Missing paginated page: ${rel}`);
    continue;
  }
  const content = fs.readFileSync(abs, 'utf8');
  for (const requiredComponent of ['DataTableToolbar', 'SortableTh', 'PaginationNav']) {
    if (!content.includes(requiredComponent)) {
      failures.push(`${rel} is missing reusable component ${requiredComponent}`);
    }
  }
}

if (failures.length > 0) {
  console.error('Architecture & UI Quality Gate FAILED:');
  for (const msg of failures) {
    console.error(`  - ${msg}`);
  }
  process.exit(1);
}

console.log(
  'Architecture & UI Quality Gate PASSED: Clean Architecture boundaries, >=44px tap targets, and dynamic table reuse verified.',
);
