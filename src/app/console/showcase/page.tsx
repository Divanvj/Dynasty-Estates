import { notFound } from "next/navigation";

import { isShowcase } from "@/lib/site-mode";

import { ShowcaseSwitchPage } from "./showcase-switch";

// The Showcase switch (spec docs/superpowers/specs/2026-12-17-showcase-design.md,
// 7.3). Only the private showcase has this page; live's sidebar links out to it.
export default function ShowcasePage() {
  if (!isShowcase()) notFound();
  return <ShowcaseSwitchPage />;
}
