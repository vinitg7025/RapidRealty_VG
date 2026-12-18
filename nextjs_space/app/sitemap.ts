export const revalidate = 3600;

import { MetadataRoute } from 'next';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { APPROVED_SECTIONS } from '@/lib/microsite-data';
import { getSiteUrl } from '@/lib/seo';

const getCachedPublishedMicrositesForSitemap = unstable_cache(
  async () => {
    return prisma.microsite.findMany({
      where: { status: 'PUBLISHED' },
      select: { slug: true, updatedAt: true },
    });
  },
  ['sitemap-published-microsites'],
  {
    revalidate: 3600,
    tags: ['microsites', 'sitemap'],
  }
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteUrl();

  try {
    const publishedMicrosites = await getCachedPublishedMicrositesForSitemap();

    const micrositesEntries: MetadataRoute.Sitemap = [];

    publishedMicrosites.forEach((site) => {
      const lastModified = new Date(site.updatedAt);

      // Main project URL
      micrositesEntries.push({
        url: `${baseUrl}/${site.slug}`,
        lastModified,
        changeFrequency: 'daily',
        priority: 0.8,
      });

      // Approved Section URLs
      APPROVED_SECTIONS.forEach((section) => {
        micrositesEntries.push({
          url: `${baseUrl}/${site.slug}/${section}`,
          lastModified,
          changeFrequency: 'daily',
          priority: 0.6,
        });
      });
    });

    const staticEntries: MetadataRoute.Sitemap = [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'weekly',
        priority: 1.0,
      },
    ];

    return [...staticEntries, ...micrositesEntries];
  } catch (error) {
    console.error('Error generating sitemap:', error);
    return [
      {
        url: baseUrl,
        lastModified: new Date(),
        changeFrequency: 'weekly',
        priority: 1.0,
      },
    ];
  }
}
