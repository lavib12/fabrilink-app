import { useLocalSearchParams } from "expo-router";

import { ErrorState, LoadingState } from "@/components/ui";
import { useRoll } from "@/hooks/queries";
import { ListingForm } from "@/screens/ListingForm";

/** The mill that listed a fabric, or an admin, changes it here. */
export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const roll = useRoll(id);
  if (roll.isPending) return <LoadingState />;
  if (roll.isError || !roll.data) return <ErrorState error={roll.error} onRetry={() => void roll.refetch()} />;
  return <ListingForm editRoll={roll.data} />;
}
