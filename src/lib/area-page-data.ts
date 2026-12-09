import { notFound } from "next/navigation";

import { areaRobots, areaSlug, areaVerdict, knownCityName, pathSlug } from "@/lib/area-pages";
import { getPropertyList, matchProvinceName, southAfricanCitiesByProvince, type PropertyRecord } from "@/lib/property-data";
import { getRecordsByLocation } from "@/lib/property-service";

/*
  What the for-sale and to-rent area pages show, or a 404 for a place that is
  not real (tracker 2.23; the rules are in lib/area-pages.ts). Each page calls
  this from both the page and its generateMetadata; the catalogue is cached,
  so the second call is cheap.
*/

type Deal = "sale" | "rent";

export type ProvincePage = {
  provName: string;
  /** The province as the site's links write it, whatever alias was typed (gp, kzn). */
  provSlug: string;
  knownCities: readonly string[];
  properties: PropertyRecord[];
  /** Set only for an area with no homes yet: shown, but not indexed. */
  robots?: { index: boolean; follow: boolean };
};

export type CityPage = ProvincePage & { cityName: string; citySlug: string };

function capitalize(str: string): string {
  return str
    .split(/[-_ ]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

async function province(input: string, deal: Deal) {
  const provName = matchProvinceName(input);
  if (!provName) notFound();
  const inProvince = getRecordsByLocation({ province: provName, transactionType: deal, properties: await getPropertyList() });
  return { provName, provSlug: pathSlug(provName), knownCities: southAfricanCitiesByProvince[provName] ?? [], inProvince };
}

export async function loadProvincePage(input: { province: string; deal: Deal }): Promise<ProvincePage> {
  const { inProvince, ...rest } = await province(input.province, input.deal);
  const verdict = areaVerdict({ provinceKnown: true, homes: inProvince.length });
  return { ...rest, properties: inProvince, robots: areaRobots(verdict) };
}

export async function loadCityPage(input: { province: string; city: string; deal: Deal }): Promise<CityPage> {
  const { inProvince, ...rest } = await province(input.province, input.deal);
  const knownCity = knownCityName(input.city, rest.knownCities);

  let cityName: string;
  let properties: PropertyRecord[];
  if (knownCity) {
    cityName = knownCity;
    properties = getRecordsByLocation({ province: rest.provName, city: knownCity, transactionType: input.deal, properties: inProvince });
  } else {
    // Not on our list of cities: the page exists only while homes are listed
    // there, matched on the whole name. A partial match would let any
    // fragment ("/for-sale/gauteng/a") stand in for a real place.
    const want = areaSlug(input.city);
    properties = inProvince.filter((record) => areaSlug(record.city ?? "") === want);
    cityName = properties[0]?.city || capitalize(input.city);
  }

  const verdict = areaVerdict({ provinceKnown: true, cityKnown: knownCity !== null, homes: properties.length });
  if (verdict === "not-found") notFound();

  return { ...rest, cityName, citySlug: pathSlug(cityName), properties, robots: areaRobots(verdict) };
}
