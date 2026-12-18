import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { parseCoordinateInput } from '../lib/coordinates';

const prisma = new PrismaClient();

interface CliOptions {
  apply: boolean;
  filePath: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  const apply = argv.includes('--apply') || argv.includes('--write');
  const fileIndex = argv.findIndex((arg) => arg === '--file');
  const rawFile =
    fileIndex !== -1 && argv[fileIndex + 1]
      ? argv[fileIndex + 1]
      : path.join(process.cwd(), 'database', 'project-coordinates.csv');

  return {
    apply,
    filePath: path.isAbsolute(rawFile) ? rawFile : path.resolve(process.cwd(), rawFile),
  };
}

function normalizeText(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function extractSlugFromInput(rawSlugOrUrl: string): string {
  const trimmed = rawSlugOrUrl.trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    } catch {
      return '';
    }
  }

  return trimmed.replace(/^\/+|\/+$/g, '').toLowerCase();
}

function getField(row: Record<string, string>, aliases: string[]): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = alias.toLowerCase();
    const found = entries.find(([k]) => k.trim().toLowerCase() === target);
    if (found && String(found[1] ?? '').trim() !== '') {
      return String(found[1]).trim();
    }
  }
  return '';
}

function coordsEqual(a: number | null, b: number): boolean {
  return a !== null && Math.abs(a - b) < 1e-9;
}

async function main() {
  const { apply, filePath } = parseCliArgs(process.argv.slice(2));

  if (!fs.existsSync(filePath)) {
    throw new Error(`CSV file not found: ${filePath}`);
  }

  const csvRaw = fs.readFileSync(filePath, 'utf-8');
  const rows = parse(csvRaw, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  }) as Record<string, string>[];

  const dbHost = (() => {
    try {
      return new URL(process.env.DATABASE_URL ?? '').host;
    } catch {
      return 'unknown';
    }
  })();

  console.log(`\n========================================`);
  console.log(`Microsite Coordinates Backfill (${apply ? 'APPLY MODE' : 'DRY-RUN PREVIEW'})`);
  console.log(`Database host : ${dbHost}`);
  console.log(`CSV file      : ${filePath}`);
  console.log(`CSV rows read : ${rows.length}`);
  console.log(`========================================\n`);

  const [microsites, redirects] = await Promise.all([
    prisma.microsite.findMany({
      select: {
        id: true,
        slug: true,
        projectName: true,
        builderName: true,
        status: true,
        latitude: true,
        longitude: true,
      },
    }),
    prisma.slugRedirect.findMany({
      select: {
        oldSlug: true,
        newSlug: true,
      },
    }),
  ]);

  const bySlug = new Map<string, (typeof microsites)[number]>();
  const byProjectName = new Map<string, (typeof microsites)[number][]>();

  for (const site of microsites) {
    bySlug.set(normalizeText(site.slug), site);
    const nameKey = normalizeText(site.projectName);
    if (nameKey) {
      const list = byProjectName.get(nameKey) ?? [];
      list.push(site);
      byProjectName.set(nameKey, list);
    }
  }

  const redirectMap = new Map<string, string>();
  for (const r of redirects) {
    redirectMap.set(normalizeText(r.oldSlug), normalizeText(r.newSlug));
  }

  interface PendingUpdate {
    rowNum: string;
    micrositeId: string;
    slug: string;
    projectName: string;
    status: string;
    matchBy: 'slug' | 'slug-redirect' | 'projectName' | 'projectName+builder';
    prevLat: number | null;
    prevLng: number | null;
    lat: number;
    lng: number;
  }

  interface SkippedRow {
    rowNum: string;
    projectName: string;
    builderName: string;
    slugCandidate: string;
    reason: string;
  }

  interface UnmatchedRow {
    rowNum: string;
    projectName: string;
    builderName: string;
    slugCandidate: string;
    latitude: string;
    longitude: string;
  }

  const toUpdate: PendingUpdate[] = [];
  const skipped: SkippedRow[] = [];
  const unmatched: UnmatchedRow[] = [];
  const seenMicrositeIds = new Map<string, string>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = getField(row, ['#', 'row', 'sr', 'index']) || String(i + 1);
    const projectName = getField(row, ['Project', 'projectName', 'project_name', 'name']);
    const builderName = getField(row, ['Builder', 'builderName', 'builder_name']);
    const slugRaw = getField(row, ['slug', 'Microsite URL', 'micrositeUrl', 'microsite_url', 'url']);
    const latRaw = getField(row, ['Latitude', 'latitude', 'lat']);
    const lngRaw = getField(row, ['Longitude', 'longitude', 'lng', 'lon']);

    const slugCandidate = extractSlugFromInput(slugRaw);

    const latParsed = parseCoordinateInput(latRaw, 'latitude');
    const lngParsed = parseCoordinateInput(lngRaw, 'longitude');

    if (
      !latParsed.provided ||
      !lngParsed.provided ||
      latParsed.value === null ||
      lngParsed.value === null ||
      !latParsed.valid ||
      !lngParsed.valid
    ) {
      skipped.push({
        rowNum,
        projectName,
        builderName,
        slugCandidate,
        reason: `Invalid or missing coordinates (lat="${latRaw}", lng="${lngRaw}")`,
      });
      continue;
    }

    let matched: (typeof microsites)[number] | undefined;
    let matchBy: PendingUpdate['matchBy'] = 'slug';

    // 1. Match by slug first (including SlugRedirect lookup if slug was renamed)
    if (slugCandidate) {
      matched = bySlug.get(slugCandidate);
      if (!matched) {
        const redirectedSlug = redirectMap.get(slugCandidate);
        if (redirectedSlug) {
          matched = bySlug.get(redirectedSlug);
          if (matched) matchBy = 'slug-redirect';
        }
      }
    }

    // 2. Fall back to case-insensitive projectName
    if (!matched && projectName) {
      const nameMatches = byProjectName.get(normalizeText(projectName)) ?? [];
      if (nameMatches.length === 1) {
        matched = nameMatches[0];
        matchBy = 'projectName';
      } else if (nameMatches.length > 1) {
        // Disambiguate using builderName only if it narrows cleanly to 1 record
        const bNorm = normalizeText(builderName);
        const builderNarrowed = bNorm
          ? nameMatches.filter((m) => {
              const dbBuilder = normalizeText(m.builderName);
              return dbBuilder === bNorm || dbBuilder.includes(bNorm) || bNorm.includes(dbBuilder);
            })
          : [];
        if (builderNarrowed.length === 1) {
          matched = builderNarrowed[0];
          matchBy = 'projectName+builder';
        } else {
          skipped.push({
            rowNum,
            projectName,
            builderName,
            slugCandidate,
            reason: `Ambiguous projectName match (${nameMatches.length} DB records: ${nameMatches
              .map((m) => m.slug)
              .join(', ')})`,
          });
          continue;
        }
      }
    }

    if (!matched) {
      unmatched.push({
        rowNum,
        projectName,
        builderName,
        slugCandidate,
        latitude: latRaw,
        longitude: lngRaw,
      });
      continue;
    }

    const existingTargetRow = seenMicrositeIds.get(matched.id);
    if (existingTargetRow) {
      skipped.push({
        rowNum,
        projectName,
        builderName,
        slugCandidate: matched.slug,
        reason: `Duplicate match for DB record already claimed by CSV row #${existingTargetRow}`,
      });
      continue;
    }
    seenMicrositeIds.set(matched.id, rowNum);

    if (
      coordsEqual(matched.latitude, latParsed.value) &&
      coordsEqual(matched.longitude, lngParsed.value)
    ) {
      skipped.push({
        rowNum,
        projectName,
        builderName,
        slugCandidate: matched.slug,
        reason: 'Coordinates already up to date in database',
      });
      continue;
    }

    toUpdate.push({
      rowNum,
      micrositeId: matched.id,
      slug: matched.slug,
      projectName: matched.projectName,
      status: matched.status,
      matchBy,
      prevLat: matched.latitude,
      prevLng: matched.longitude,
      lat: latParsed.value,
      lng: lngParsed.value,
    });
  }

  let updatedCount = 0;

  if (toUpdate.length > 0) {
    console.log(
      `${apply ? 'Applying' : 'Would apply'} updates to ${toUpdate.length} matched microsite(s):`
    );
    for (const item of toUpdate) {
      console.log(
        `  [#${item.rowNum}] [${item.matchBy}] ${item.slug} ("${item.projectName}", ${item.status}) : (${item.prevLat ?? 'null'}, ${item.prevLng ?? 'null'}) -> (${item.lat}, ${item.lng})`
      );
      if (apply) {
        await prisma.microsite.update({
          where: { id: item.micrositeId },
          data: {
            latitude: item.lat,
            longitude: item.lng,
          },
        });
        updatedCount++;
      }
    }
    console.log('');
  }

  if (skipped.length > 0) {
    console.log(`Skipped rows (${skipped.length}):`);
    for (const s of skipped) {
      console.log(
        `  [#${s.rowNum}] "${s.projectName}" (${s.slugCandidate || 'no-slug'}): ${s.reason}`
      );
    }
    console.log('');
  }

  if (unmatched.length > 0) {
    console.log(`Unmatched rows (${unmatched.length}):`);
    for (const u of unmatched) {
      console.log(
        `  [#${u.rowNum}] Project="${u.projectName}" | Builder="${u.builderName}" | Slug="${u.slugCandidate}" | (${u.latitude}, ${u.longitude})`
      );
    }
    console.log('');
  }

  console.log(`========================================`);
  console.log(`SUMMARY (${apply ? 'APPLIED' : 'DRY-RUN'})`);
  console.log(`  Total database records : ${microsites.length}`);
  console.log(`  Total CSV rows         : ${rows.length}`);
  console.log(
    `  Total ${apply ? 'updated' : 'matched (to update)'}: ${apply ? updatedCount : toUpdate.length}`
  );
  console.log(`  Total skipped          : ${skipped.length}`);
  console.log(`  Total unmatched        : ${unmatched.length}`);
  console.log(`========================================`);

  if (!apply) {
    console.log(`\nDry-run complete. No database records were modified.`);
    console.log(`Run with --apply to persist changes:`);
    console.log(`  npx tsx scripts/backfill-coordinates.ts --apply\n`);
  }
}

main()
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
