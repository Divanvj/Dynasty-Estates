import React from "react";
import { featureLabel } from "@/lib/feature-labels";
import { pathSlug } from "@/lib/area-pages";
import { matchProvinceName, type PropertyRecord } from "@/lib/property-data";
import { SITE_URL } from "@/lib/site-url";
import { jsonLd } from "@/lib/json-ld";

interface SeoStructuredDataProps {
  property: PropertyRecord;
  siteUrl?: string;
}

export default function SeoStructuredData({
  property,
  siteUrl = SITE_URL,
}: SeoStructuredDataProps) {
  const propertyUrl = `${siteUrl}/property/${property.slug}`;
  const isRental = property.listingType === "rent";

  const transactionTypeSlug = isRental ? "to-rent" : "for-sale";

  // Breadcrumbs follow the area pages: province and city only when the listing
  // names a real one. Missing values used to become "Gauteng" / "Johannesburg"
  // (tracker 2.23: never fill in a missing listing detail).
  const provName = property.province ? matchProvinceName(property.province) : null;
  const crumbs: { name: string; item: string }[] = [
    { name: "Home", item: siteUrl },
    { name: isRental ? "To Rent" : "For Sale", item: `${siteUrl}/${transactionTypeSlug}` },
  ];
  if (provName) {
    const provPath = `${siteUrl}/${transactionTypeSlug}/${pathSlug(provName)}`;
    crumbs.push({ name: provName, item: provPath });
    if (property.city) crumbs.push({ name: property.city, item: `${provPath}/${pathSlug(property.city)}` });
  }
  crumbs.push({ name: property.title, item: propertyUrl });

  const breadcrumbsSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
  };

  const isApartment = property.type === "Apartment" || property.type === "Penthouse";
  const accommodationType = isApartment ? "Apartment" : "SingleFamilyResidence";

  const realEstateListingSchema = {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    name: property.title,
    description: property.description,
    url: propertyUrl,
    image: property.gallery && property.gallery.length > 0 ? property.gallery : [property.image],
    // The listing's own date, or none: a fixed date on every listing told
    // search engines they were all posted on 20 Jan 2026 (tracker 2.23).
    ...(property.publishedAt ? { datePosted: property.publishedAt } : {}),
    offers: {
      "@type": "Offer",
      price: property.numericPrice,
      priceCurrency: "ZAR",
      availability:
        property.status === "Sold" || property.status === "Rented"
          ? "https://schema.org/Discontinued"
          : // S1-8: an offer is in and the listing is still live, which is what
            // LimitedAvailability says; it is not off the market yet.
            property.status === "Under offer"
            ? "https://schema.org/LimitedAvailability"
            : "https://schema.org/InStock",
      ...(property.publishedAt ? { validFrom: property.publishedAt } : {}),
      businessFunction: isRental
        ? "http://purl.org/goodrelations/v1#LeaseOut"
        : "http://purl.org/goodrelations/v1#Sell",
    },
    contentLocation: {
      "@type": "Place",
      name: `${property.suburb || property.location || ""}`,
      address: {
        "@type": "PostalAddress",
        streetAddress: property.location || "",
        addressLocality: property.city || undefined,
        addressRegion: property.province || undefined,
        addressCountry: "ZA",
      },
    },
    about: {
      "@type": accommodationType,
      name: property.title,
      numberOfBedrooms: property.beds,
      numberOfBathroomsTotal: property.baths,
      // Only a stated floor size; this used to fall back to 350 m².
      ...(/[0-9]/.test(property.area)
        ? {
            floorSize: {
              "@type": "QuantitativeValue",
              value: parseInt(property.area.replace(/[^0-9]/g, ""), 10),
              unitCode: "MTK", // Square meters
            },
          }
        : {}),
      amenityFeature: property.features.map((f) => ({
        "@type": "LocationFeatureSpecification",
        name: featureLabel(f),
        value: true,
      })),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbsSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(realEstateListingSchema) }}
      />
    </>
  );
}

