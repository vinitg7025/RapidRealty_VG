import type { Metadata } from 'next';

export const DEFAULT_SITE_URL = 'https://www.11estates.com';

export function getSiteUrl(): string {
  const candidate =
    process.env.NEXT_PUBLIC_CANONICAL_SITE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    DEFAULT_SITE_URL;
  const normalized = candidate.replace(/\/+$/, '');
  // Never emit the internal CMS/proxy origin as canonical site URL
  if (normalized.includes('app.11estates.com')) {
    return DEFAULT_SITE_URL;
  }
  return normalized;
}

export function getAssetOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_ASSET_PREFIX;
  if (configured) return configured.replace(/\/+$/, '');
  if (process.env.VERCEL_ENV === 'production') {
    return 'https://app.11estates.com';
  }
  return getSiteUrl();
}

export function getCanonicalUrl(path: string): string {
  const baseUrl = getSiteUrl();
  if (!path || path === '/') return baseUrl;

  let cleanPath = path.split('?')[0].split('#')[0];
  cleanPath = cleanPath.replace(/^\/+|\/+$/g, '');
  return `${baseUrl}/${cleanPath}`;
}

export function slugify(text: string): string {
  return (text ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function cleanBuilderName(name: string): string {
  return (name ?? '')
    .replace(/\b(realty|realtors|group|developers|builders|builder|real estate|properties|homes|constructions|infrastructure|infra|holdings|ventures|projects|limited|ltd|pvt|private)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function generateMicrositeSlugs(builderName: string, projectName: string) {
  const cleanedBuilder = cleanBuilderName(builderName);
  const builderSlug = slugify(cleanedBuilder || builderName);

  // Clean project name: remove the builder's cleaned name and its individual words
  let cleanedProject = projectName;

  const builderWords = cleanedBuilder.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  for (const word of builderWords) {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    cleanedProject = cleanedProject.replace(regex, '');
  }

  // Also remove common builder terms from the project name just in case
  cleanedProject = cleanBuilderName(cleanedProject);

  const projectSlug = slugify(cleanedProject || projectName);

  return {
    builderSlug,
    projectSlug,
    fullSlug: builderSlug && projectSlug ? `${builderSlug}/${projectSlug}` : (builderSlug || projectSlug),
  };
}

export function generateImageAltText(
  projectName: string,
  imageType: 'hero' | 'gallery' | 'masterPlan' | 'floorPlan' | 'logo',
  imagePathOrConfig?: string
): string {
  const project = projectName || 'Project';

  if (imageType === 'masterPlan') {
    return `${project} Master Plan`;
  }
  if (imageType === 'logo') {
    return `${project} Builder Logo`;
  }
  if (imageType === 'floorPlan') {
    const config = imagePathOrConfig ? imagePathOrConfig.trim() : '';
    return `${project} ${config ? config + ' ' : ''}Floor Plan`;
  }

  // For hero and gallery images, check the filename/path
  const path = imagePathOrConfig || '';
  const filename = path.split('/').pop()?.toLowerCase() || '';

  if (filename.includes('pool') || filename.includes('swimming')) {
    return `${project} Swimming Pool`;
  }
  if (filename.includes('gym') || filename.includes('fitness') || filename.includes('workout')) {
    return `${project} Gym`;
  }
  if (filename.includes('club') || filename.includes('clubhouse')) {
    return `${project} Clubhouse`;
  }
  if (filename.includes('lobby') || filename.includes('entrance')) {
    return `${project} Lobby`;
  }
  if (filename.includes('garden') || filename.includes('park') || filename.includes('lawn') || filename.includes('landscape')) {
    return `${project} Garden`;
  }
  if (filename.includes('interior') || filename.includes('living') || filename.includes('bedroom') || filename.includes('kitchen') || filename.includes('flat') || filename.includes('show')) {
    return `${project} Interior View`;
  }
  if (filename.includes('master') && filename.includes('plan')) {
    return `${project} Master Plan`;
  }
  if (filename.includes('exterior') || filename.includes('elevation') || filename.includes('facade') || filename.includes('outside') || filename.includes('rendering') || filename.includes('view')) {
    return `${project} Exterior View`;
  }

  if (imageType === 'hero') {
    return `${project} Exterior View`;
  }
  return `${project} Gallery Image`;
}

export function formatPlaceLabel(location?: string, city?: string): string {
  const microMarket = (location ?? '').trim();
  const resolvedCity = (city ?? '').trim() || 'Mumbai';

  if (!microMarket) return resolvedCity;
  if (microMarket.toLowerCase().includes(resolvedCity.toLowerCase())) {
    return microMarket;
  }
  return `${microMarket}, ${resolvedCity}`;
}

function formatInrPrice(raw: string): string {
  const clean = (raw ?? '').trim();
  if (!clean) return '';
  if (clean.startsWith('₹') || /^inr\b/i.test(clean) || /^rs\.?/i.test(clean)) {
    return clean;
  }
  return `₹${clean}`;
}

function formatAreaValue(raw: string): string {
  const clean = (raw ?? '').trim();
  if (!clean) return '';
  if (/\bsq\.?\s*ft\.?|\bsqft|\bsq\.?\s*m|\bacres?\b/i.test(clean)) {
    return clean;
  }
  return `${clean} sq.ft.`;
}

export interface ProjectFactSheet {
  developer: string;
  microMarket: string;
  configurations: string;
  carpetArea: string;
  priceRange: string;
  possessionDate: string;
  mahareraId: string;
}

/**
 * Builds the 7-field project fact sheet rendered in SSR HTML and JSON-LD.
 */
export function buildProjectFactSheet(microsite: any): ProjectFactSheet {
  const pricing: any[] = Array.isArray(microsite?.pricingData) ? microsite.pricingData : [];
  const validPricing = pricing.filter((p) => p?.config?.trim() || p?.area?.trim() || p?.price?.trim());

  const developer = (microsite?.builderName ?? '').trim() || 'Available on Request';
  const microMarket = formatPlaceLabel(microsite?.location, microsite?.city);

  const uniqueConfigs = Array.from(
    new Set(
      validPricing
        .map((p) => (p?.config ?? '').trim())
        .filter(Boolean)
    )
  );
  const configurations = uniqueConfigs.length > 0 ? uniqueConfigs.join(', ') : 'Available on Request';

  const areaCandidates: string[] = [];
  for (const p of validPricing) {
    const customCarpet = Array.isArray(p?.customFields)
      ? p.customFields.find((cf: any) => /carpet|area/i.test(cf?.key ?? '') && cf?.value?.trim())
      : null;
    const rawArea = (customCarpet?.value ?? p?.area ?? '').trim();
    if (rawArea) {
      areaCandidates.push(formatAreaValue(rawArea));
    }
  }
  const uniqueAreas = Array.from(new Set(areaCandidates));
  const carpetArea = uniqueAreas.length > 0 ? uniqueAreas.join(', ') : 'Available on Request';

  const minRaw = (microsite?.priceRangeMin ?? '').trim();
  const maxRaw = (microsite?.priceRangeMax ?? '').trim();
  let priceRange = 'On Request';
  if (minRaw && maxRaw) {
    priceRange = `${formatInrPrice(minRaw)} – ${formatInrPrice(maxRaw)}`;
  } else if (minRaw) {
    priceRange = `${formatInrPrice(minRaw)} Onwards`;
  } else if (maxRaw) {
    priceRange = `Up to ${formatInrPrice(maxRaw)}`;
  } else {
    const configPrices = Array.from(
      new Set(validPricing.map((p) => formatInrPrice(p?.price ?? '')).filter(Boolean))
    );
    if (configPrices.length === 1) {
      priceRange = configPrices[0];
    } else if (configPrices.length > 1) {
      priceRange = `${configPrices[0]} – ${configPrices[configPrices.length - 1]}`;
    }
  }

  const possessionDate = (microsite?.possessionDate ?? '').trim() || 'On Request';

  const reraQrCodes: any[] = Array.isArray(microsite?.reraQrCodes) ? microsite.reraQrCodes : [];
  const reraIds = Array.from(
    new Set(
      [
        (microsite?.reraNumber ?? '').trim(),
        ...reraQrCodes.map((r) => (r?.reraNumber ?? '').trim()),
      ].filter(Boolean)
    )
  );
  const mahareraId = reraIds.length > 0 ? reraIds.join(', ') : 'Available on Request';

  return {
    developer,
    microMarket,
    configurations,
    carpetArea,
    priceRange,
    possessionDate,
    mahareraId,
  };
}

export interface ProjectFaqItem {
  question: string;
  answer: string;
}

/**
 * Returns 4 project-specific buyer FAQs for initial SSR HTML and FAQPage JSON-LD.
 * Preserves valid project-specific FAQs from the database first and tops up deterministically.
 */
export function buildProjectBuyerFaqs(microsite: any, factSheetInput?: ProjectFactSheet): ProjectFaqItem[] {
  const factSheet = factSheetInput ?? buildProjectFactSheet(microsite);
  const projectName = (microsite?.projectName ?? '').trim() || 'this project';
  const builderName = factSheet.developer;
  const microMarket = factSheet.microMarket;

  const rawFaqs: any[] = Array.isArray(microsite?.faqs) ? microsite.faqs : [];
  const customProjectFaqs: ProjectFaqItem[] = rawFaqs
    .filter((f) => {
      const q = (f?.question ?? '').trim();
      const a = (f?.answer ?? '').trim();
      if (!q || !a) return false;
      // Exclude generic 11 Estates boilerplate if saved inside project faqs
      if (/why\s+(to\s+)?work\s+with\s+11\s*estates|different\s+from\s+a\s+traditional\s+broker|brokerage\s+or\s+service\s+fees/i.test(q)) {
        return false;
      }
      return true;
    })
    .map((f) => ({
      question: f.question.trim(),
      answer: f.answer.trim(),
    }));

  const connectivity: any[] = Array.isArray(microsite?.connectivityData)
    ? microsite.connectivityData.filter((c: any) => c?.place?.trim())
    : [];
  const amenities: string[] = Array.isArray(microsite?.amenities)
    ? microsite.amenities.map((a: any) => String(a ?? '').trim()).filter(Boolean)
    : [];

  const connectivitySummary =
    connectivity.length > 0
      ? `Nearby landmarks include ${connectivity
          .slice(0, 3)
          .map((c: any) => {
            const detail = [c?.time?.trim(), c?.distance?.trim()].filter(Boolean).join(' / ');
            return detail ? `${c.place.trim()} (${detail})` : c.place.trim();
          })
          .join(', ')}.`
      : `It offers direct connectivity to major arterial roads and transit corridors in ${microMarket}.`;

  const amenitySummary =
    amenities.length > 0
      ? ` Key lifestyle amenities include ${amenities.slice(0, 5).join(', ')}.`
      : '';

  const generatedCandidates: Array<{ topicRegex: RegExp; faq: ProjectFaqItem }> = [
    {
      topicRegex: /config|bhk|carpet|area|layout|size/i,
      faq: {
        question: `What configurations and carpet areas are available at ${projectName} in ${microMarket}?`,
        answer:
          factSheet.configurations !== 'Available on Request'
            ? `${projectName} by ${builderName} offers ${factSheet.configurations} residences with carpet areas of ${factSheet.carpetArea}. Detailed unit layouts and floor plans can be reviewed on this page or in the project brochure.`
            : `Configuration options and carpet area details for ${projectName} by ${builderName} in ${microMarket} are available in the project dossier and floor plans upon enquiry with 11 Estates.`,
      },
    },
    {
      topicRegex: /price|cost|budget|rate|indicative/i,
      faq: {
        question: `What is the indicative price range for ${projectName} by ${builderName}?`,
        answer:
          factSheet.priceRange !== 'On Request'
            ? `Indicative pricing at ${projectName} in ${microMarket} is ${factSheet.priceRange}, varying by configuration, floor rise, and payment plan. 11 Estates represents buyers directly with ${builderName} at zero brokerage to help negotiate optimal commercial terms.`
            : `Indicative pricing for ${projectName} by ${builderName} in ${microMarket} is available on request. Connect with an 11 Estates advisor for the latest cost sheet, payment schedule, and direct developer negotiation at zero brokerage.`,
      },
    },
    {
      topicRegex: /possession|rera|maharera|completion|handover/i,
      faq: {
        question: `What is the possession timeline and MahaRERA ID for ${projectName}?`,
        answer: `The expected possession timeline for ${projectName} is ${factSheet.possessionDate}, and its MahaRERA registration ID is ${factSheet.mahareraId}. Buyers can verify RERA registration and project milestones directly with our advisory team.`,
      },
    },
    {
      topicRegex: /where|location|connectivity|amenit|landmark|micro-market/i,
      faq: {
        question: `Where is ${projectName} located and what connectivity and amenities does it offer?`,
        answer: `${projectName} is located in ${microMarket}, developed by ${builderName}. ${connectivitySummary}${amenitySummary}`,
      },
    },
  ];

  const selected: ProjectFaqItem[] = [...customProjectFaqs.slice(0, 4)];
  for (const candidate of generatedCandidates) {
    if (selected.length >= 4) break;
    const alreadyCovered = selected.some((existing) => candidate.topicRegex.test(existing.question));
    if (!alreadyCovered) {
      selected.push(candidate.faq);
    }
  }

  for (const candidate of generatedCandidates) {
    if (selected.length >= 4) break;
    if (!selected.some((existing) => existing.question === candidate.faq.question)) {
      selected.push(candidate.faq);
    }
  }

  return selected.slice(0, 4);
}

export function generateOrganizationSchema() {
  const siteUrl = getSiteUrl();
  const assetOrigin = getAssetOrigin();
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: '11 Estates',
    url: siteUrl,
    logo: `${assetOrigin}/og-image.png`,
  };
}

export function generateBreadcrumbSchema(
  builderName: string,
  builderSlug: string,
  projectName: string,
  projectSlug: string
) {
  const siteUrl = getSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: siteUrl,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: builderName,
        item: `${siteUrl}/${builderSlug}`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: projectName,
        item: `${siteUrl}/${builderSlug}/${projectSlug}`,
      },
    ],
  };
}

export function generateFAQSchema(faqs: Array<{ question: string; answer: string }>) {
  if (!faqs || faqs.length === 0) return null;
  const filteredFaqs = faqs.filter((f) => f.question?.trim() && f.answer?.trim());
  if (filteredFaqs.length === 0) return null;

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: filteredFaqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer.trim(),
      },
    })),
  };
}

export function generateRealEstateListingSchema(microsite: any, factSheetInput?: ProjectFactSheet) {
  const factSheet = factSheetInput ?? buildProjectFactSheet(microsite);
  const siteUrl = getSiteUrl();
  const cleanSlug = (microsite?.slug ?? '').replace(/^\/+|\/+$/g, '');
  const mainUrl = `${siteUrl}/${cleanSlug}`;
  const isCommercial = microsite?.projectType === 'Commercial';
  const projectType = isCommercial ? 'CommercialProperty' : 'ApartmentComplex';
  const heroImages: string[] = Array.isArray(microsite?.heroImageUrls)
    ? microsite.heroImageUrls.filter(Boolean)
    : [];
  const pricingData: Array<{ config?: string; area?: string; price?: string }> = Array.isArray(
    microsite?.pricingData
  )
    ? microsite.pricingData
    : [];

  const offers = pricingData
    .filter((p) => p?.config?.trim() && p?.price?.trim())
    .map((p) => ({
      '@type': 'Offer',
      name: p.config!.trim(),
      price: p.price!.trim(),
      priceCurrency: 'INR',
      url: mainUrl,
    }));

  const additionalProperty = [
    { '@type': 'PropertyValue', name: 'Developer', value: factSheet.developer },
    { '@type': 'PropertyValue', name: 'Micro-Market', value: factSheet.microMarket },
    { '@type': 'PropertyValue', name: 'Configurations', value: factSheet.configurations },
    { '@type': 'PropertyValue', name: 'Carpet Area', value: factSheet.carpetArea },
    { '@type': 'PropertyValue', name: 'Price Range', value: factSheet.priceRange },
    { '@type': 'PropertyValue', name: 'Possession Date', value: factSheet.possessionDate },
    { '@type': 'PropertyValue', name: 'MahaRERA ID', value: factSheet.mahareraId },
  ];

  const about: Record<string, any> = {
    '@type': projectType,
    '@id': `${mainUrl}#project`,
    name: microsite?.projectName ?? '',
    url: mainUrl,
    address: {
      '@type': 'PostalAddress',
      addressLocality: (microsite?.location ?? '').trim() || factSheet.microMarket,
      addressRegion: (microsite?.city ?? '').trim() || 'Mumbai',
      addressCountry: 'IN',
    },
    additionalProperty,
  };

  if (factSheet.developer && factSheet.developer !== 'Available on Request') {
    about.brand = {
      '@type': 'Organization',
      name: factSheet.developer,
    };
  }

  if (factSheet.mahareraId && factSheet.mahareraId !== 'Available on Request') {
    about.identifier = {
      '@type': 'PropertyValue',
      name: 'MahaRERA ID',
      value: factSheet.mahareraId,
    };
  }

  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    '@id': `${mainUrl}#listing`,
    url: mainUrl,
    name: `${microsite?.projectName ?? ''} by ${factSheet.developer} in ${factSheet.microMarket}`,
    description:
      (microsite?.projectDescription ?? '').trim() ||
      `Explore ${microsite?.projectName ?? ''} in ${factSheet.microMarket} by ${factSheet.developer}. View configurations, carpet areas, indicative pricing, possession timeline & brochure details via 11 Estates.`,
    provider: {
      '@type': 'RealEstateAgent',
      name: '11 Estates',
      url: siteUrl,
    },
    about,
  };

  if (heroImages.length > 0) {
    schema.image = heroImages;
  }

  if (microsite?.createdAt) {
    const parsedDate = new Date(microsite.createdAt);
    if (!Number.isNaN(parsedDate.getTime())) {
      schema.datePosted = parsedDate.toISOString();
    }
  }

  if (offers.length > 0) {
    schema.offers = offers;
  }

  return schema;
}

export function generateResidenceSchema(
  projectName: string,
  builderName: string,
  location: string,
  city: string,
  projectDescription: string,
  projectType: string,
  pricingData: Array<{ config: string; area: string; price: string }>,
  builderSlug: string,
  projectSlug: string
) {
  return generateRealEstateListingSchema({
    projectName,
    builderName,
    location,
    city,
    projectDescription,
    projectType,
    pricingData,
    slug: `${builderSlug}/${projectSlug}`,
  });
}

export interface SeoMetadataInput {
  projectName: string;
  builderName: string;
  location: string;
  city?: string;
  sectionSlug?: string;
}

export function generateSectionMetadata(input: SeoMetadataInput) {
  const { projectName, builderName, location, city, sectionSlug } = input;
  const placeLabel = formatPlaceLabel(location, city);
  const developer = (builderName ?? '').trim() || '11 Estates';

  let title = `${projectName} by ${developer} in ${placeLabel} – Price, Floor Plans & RERA | 11 Estates`;
  let description = `Explore ${projectName} in ${placeLabel} by ${developer}. View configurations, carpet areas, indicative pricing, possession timeline & brochure details via 11 Estates.`;

  if (sectionSlug) {
    switch (sectionSlug) {
      case 'pricing':
        title = `${projectName} by ${developer} Price & Configurations in ${placeLabel} | 11 Estates`;
        description = `Check pricing, configurations, carpet areas and payment plans for ${projectName} in ${placeLabel} by ${developer} via 11 Estates.`;
        break;
      case 'floor-plans':
        title = `${projectName} by ${developer} Floor Plans & Carpet Areas | 11 Estates`;
        description = `View floor plans, unit layouts, carpet areas, and configurations for ${projectName} in ${placeLabel} by ${developer} via 11 Estates.`;
        break;
      case 'master-plan':
        title = `${projectName} Master Plan & Layout in ${placeLabel} | 11 Estates`;
        description = `Explore the master plan layout, tower placements, and design of ${projectName} in ${placeLabel} by ${developer} via 11 Estates.`;
        break;
      case 'connectivity':
        title = `${projectName} Location & Connectivity in ${placeLabel} | 11 Estates`;
        description = `Discover location advantages, connectivity landmarks, and transit access for ${projectName} in ${placeLabel} by ${developer} via 11 Estates.`;
        break;
      case 'amenities':
        title = `${projectName} Amenities & Specifications in ${placeLabel} | 11 Estates`;
        description = `Explore lifestyle amenities, facilities, and specifications at ${projectName} in ${placeLabel} by ${developer} via 11 Estates.`;
        break;
      case 'builder':
        title = `${projectName} by ${developer} – Builder Track Record & MahaRERA | 11 Estates`;
        description = `Review ${developer}'s track record, MahaRERA registration, and project overview for ${projectName} in ${placeLabel} via 11 Estates.`;
        break;
      case 'faq':
        title = `${projectName} FAQs – Price, Possession & MahaRERA | 11 Estates`;
        description = `Find buyer answers on pricing, carpet area, possession timeline, and MahaRERA registration for ${projectName} in ${placeLabel} by ${developer}.`;
        break;
    }
  }

  return { title, description };
}

export interface AlternateLink {
  rel: string;
  hrefLang: string;
  href: string;
}

export interface MetadataInput {
  title: string;
  description: string;
  path: string;
  ogImage?: string;
  noindex?: boolean;
  alternates?: AlternateLink[];
}

export function constructMetadata(input: MetadataInput): Metadata {
  const { title, description, path, ogImage, noindex = false, alternates = [] } = input;
  const canonicalUrl = getCanonicalUrl(path);
  const siteUrl = getSiteUrl();
  const assetOrigin = getAssetOrigin();
  const defaultOg = `${assetOrigin}/og-image.png`;
  const resolvedOg = ogImage || defaultOg;

  const alternateLanguages: Record<string, string> = {};
  alternates.forEach((alt) => {
    alternateLanguages[alt.hrefLang] = alt.href;
  });

  return {
    title,
    description,
    metadataBase: new URL(siteUrl),
    alternates: {
      canonical: canonicalUrl,
      ...(Object.keys(alternateLanguages).length > 0 ? { languages: alternateLanguages } : {}),
    },
    robots: {
      index: !noindex,
      follow: !noindex,
      nocache: noindex,
      googleBot: {
        index: !noindex,
        follow: !noindex,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      images: [
        {
          url: resolvedOg,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
      type: 'website',
      siteName: '11 Estates',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [resolvedOg],
    },
    other: {
      'google-site-verification': process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || 'g-verification-placeholder',
    },
  };
}
