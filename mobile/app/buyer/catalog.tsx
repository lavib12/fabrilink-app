import { useLocalSearchParams } from "expo-router";

import { CatalogBrowser } from "@/components/CatalogBrowser";

export default function CatalogScreen() {
  // The home page opens the catalog on one category with ?category=<slug>.
  const { category } = useLocalSearchParams<{ category?: string }>();
  return <CatalogBrowser initialCategory={category} />;
}
