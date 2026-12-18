import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getFileUrl } from '@/lib/s3';

export interface MicrositeCardSummary {
  id: string;
  slug: string;
  status: string;
  projectName: string;
  builderName: string;
  location: string;
  city: string;
  thumbnailUrl: string;
}

export interface DashboardMicrositeSummary extends MicrositeCardSummary {
  updatedAt: Date;
  createdBy: { name: string | null };
  _count: { leads: number };
}

export interface ShortlistPublicMicrositeSummary {
  id: string;
  slug: string;
  projectName: string;
  builderName: string;
  location: string;
  city: string;
  priceRangeMin: string;
  priceRangeMax: string;
  firstHeroImage: string | null;
  pricingSummaries: Array<{ config: string; price: string }>;
}

interface RawDashboardMicrositeRow {
  id: string;
  slug: string;
  status: string;
  projectName: string;
  builderName: string;
  location: string;
  city: string;
  updatedAt: Date;
  firstHeroImage: string | null;
  createdByName: string | null;
  leadCount: number;
}

interface RawPickerMicrositeRow {
  id: string;
  slug: string;
  status: string;
  projectName: string;
  builderName: string;
  location: string;
  city: string;
  firstHeroImage: string | null;
}

interface RawPublicShortlistMicrositeRow {
  id: string;
  slug: string;
  projectName: string;
  builderName: string;
  location: string;
  city: string;
  priceRangeMin: string;
  priceRangeMax: string;
  firstHeroImage: string | null;
  pricingSummaries: unknown;
}

async function resolveFirstThumbnailUrl(firstHeroImage: string | null): Promise<string> {
  if (!firstHeroImage || !firstHeroImage.trim()) return '';
  try {
    return await getFileUrl(firstHeroImage.trim(), 'image/jpeg', true);
  } catch {
    return '';
  }
}

/**
 * Slim listing query for the authenticated CMS microsites table & leads filter.
 * Extracts only the first hero image string in SQL and drops heavy JSON/text columns and createdBy.email.
 */
export async function queryDashboardMicrositeSummaries(
  createdById?: string
): Promise<DashboardMicrositeSummary[]> {
  const whereClause = createdById
    ? Prisma.sql`WHERE m."createdById" = ${createdById}`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<RawDashboardMicrositeRow[]>`
    SELECT
      m."id",
      m."slug",
      m."status"::text AS "status",
      m."projectName",
      m."builderName",
      m."location",
      m."city",
      m."updatedAt",
      CASE
        WHEN pg_input_is_valid(m."heroImages", 'jsonb')
         AND jsonb_typeof(m."heroImages"::jsonb) = 'array'
         AND jsonb_typeof((m."heroImages"::jsonb)->0) = 'string'
        THEN (m."heroImages"::jsonb->>0)
        ELSE NULL
      END AS "firstHeroImage",
      u."name" AS "createdByName",
      COALESCE(lc."leadCount", 0)::int AS "leadCount"
    FROM "Microsite" m
    LEFT JOIN "User" u ON u."id" = m."createdById"
    LEFT JOIN (
      SELECT "micrositeId", COUNT(*)::int AS "leadCount"
      FROM "Lead"
      GROUP BY "micrositeId"
    ) lc ON lc."micrositeId" = m."id"
    ${whereClause}
    ORDER BY m."updatedAt" DESC
  `;

  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      slug: row.slug,
      status: row.status,
      projectName: row.projectName,
      builderName: row.builderName,
      location: row.location,
      city: row.city,
      updatedAt: row.updatedAt,
      createdBy: { name: row.createdByName },
      _count: { leads: Number(row.leadCount ?? 0) },
      thumbnailUrl: await resolveFirstThumbnailUrl(row.firstHeroImage),
    }))
  );
}

/**
 * Slim card summary query for the authenticated /shortlists property picker.
 */
export async function queryShortlistPickerMicrosites(): Promise<MicrositeCardSummary[]> {
  const rows = await prisma.$queryRaw<RawPickerMicrositeRow[]>`
    SELECT
      m."id",
      m."slug",
      m."status"::text AS "status",
      m."projectName",
      m."builderName",
      m."location",
      m."city",
      CASE
        WHEN pg_input_is_valid(m."heroImages", 'jsonb')
         AND jsonb_typeof(m."heroImages"::jsonb) = 'array'
         AND jsonb_typeof((m."heroImages"::jsonb)->0) = 'string'
        THEN (m."heroImages"::jsonb->>0)
        ELSE NULL
      END AS "firstHeroImage"
    FROM "Microsite" m
    WHERE m."status" <> 'ARCHIVED'::"MicrositeStatus"
    ORDER BY m."updatedAt" DESC
  `;

  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      slug: row.slug,
      status: row.status,
      projectName: row.projectName,
      builderName: row.builderName,
      location: row.location,
      city: row.city,
      thumbnailUrl: await resolveFirstThumbnailUrl(row.firstHeroImage),
    }))
  );
}

/**
 * Slim card query for public shortlist cards: extracts only heroImages[0] and { config, price }
 * pairs from pricingData directly in Postgres.
 */
export async function queryPublicShortlistMicrosites(
  micrositeIds: string[]
): Promise<ShortlistPublicMicrositeSummary[]> {
  if (micrositeIds.length === 0) return [];

  const rows = await prisma.$queryRaw<RawPublicShortlistMicrositeRow[]>`
    SELECT
      m."id",
      m."slug",
      m."projectName",
      m."builderName",
      m."location",
      m."city",
      m."priceRangeMin",
      m."priceRangeMax",
      CASE
        WHEN pg_input_is_valid(m."heroImages", 'jsonb')
         AND jsonb_typeof(m."heroImages"::jsonb) = 'array'
         AND jsonb_typeof((m."heroImages"::jsonb)->0) = 'string'
        THEN (m."heroImages"::jsonb->>0)
        ELSE NULL
      END AS "firstHeroImage",
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'config', COALESCE(elem->>'config', ''),
              'price', COALESCE(elem->>'price', '')
            )
            ORDER BY ord
          )
          FROM jsonb_array_elements(
            CASE
              WHEN pg_input_is_valid(m."pricingData", 'jsonb')
               AND jsonb_typeof(m."pricingData"::jsonb) = 'array'
              THEN m."pricingData"::jsonb
              ELSE '[]'::jsonb
            END
          ) WITH ORDINALITY AS t(elem, ord)
          WHERE jsonb_typeof(elem) = 'object'
            AND (
              NULLIF(btrim(COALESCE(elem->>'config', '')), '') IS NOT NULL
              OR NULLIF(btrim(COALESCE(elem->>'area', '')), '') IS NOT NULL
              OR NULLIF(btrim(COALESCE(elem->>'price', '')), '') IS NOT NULL
            )
        ),
        '[]'::jsonb
      ) AS "pricingSummaries"
    FROM "Microsite" m
    WHERE m."id" IN (${Prisma.join(micrositeIds)})
      AND m."status" <> 'ARCHIVED'::"MicrositeStatus"
  `;

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    projectName: row.projectName,
    builderName: row.builderName,
    location: row.location,
    city: row.city,
    priceRangeMin: row.priceRangeMin,
    priceRangeMax: row.priceRangeMax,
    firstHeroImage: row.firstHeroImage,
    pricingSummaries: Array.isArray(row.pricingSummaries)
      ? row.pricingSummaries.map((entry: any) => ({
          config: typeof entry?.config === 'string' ? entry.config : '',
          price: typeof entry?.price === 'string' ? entry.price : '',
        }))
      : [],
  }));
}
