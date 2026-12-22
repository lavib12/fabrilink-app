import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { catalogApi } from "@/api/endpoints/catalog";
import { companiesApi, type KycUpdate, type VerifyInput } from "@/api/endpoints/companies";
import { ordersApi, type CheckoutInput } from "@/api/endpoints/orders";
import { matchingApi } from "@/api/endpoints/matching";
import { paymentsApi } from "@/api/endpoints/payments";
import { samplesApi } from "@/api/endpoints/samples";
import type {
  AddressInput,
  Cart,
  DeliveryBy,
  FabricRollCreate,
  FabricRollUpdate,
  OrderStatus,
  PaymentAccounts,
  PaymentSubmitInput,
  SubmissionStatus,
  RollFilters,
  SampleRequestInput,
  SampleStatus,
  SourcingRequestInput,
  SourcingStatus,
  Verification,
} from "@/api/types";
import { queryKeys } from "@/queryClient";
import { useAuth } from "@/store/auth";

// ---------- Catalog ----------

export const useCategories = () =>
  useQuery({ queryKey: queryKeys.categories, queryFn: catalogApi.categories, staleTime: 10 * 60_000 });

export const useRolls = (filters: RollFilters, enabled = true) =>
  useQuery({
    queryKey: queryKeys.rolls(filters),
    queryFn: () => catalogApi.rolls(filters),
    staleTime: 2 * 60_000,
    enabled,
  });

export const useRoll = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.roll(id ?? ""),
    queryFn: () => catalogApi.roll(id as string),
    enabled: Boolean(id),
  });

export function useCreateRoll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FabricRollCreate) => catalogApi.createRoll(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rolls"] }),
  });
}

export function useUpdateRoll() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: FabricRollUpdate }) => catalogApi.updateRoll(id, input),
    onSuccess: ({ roll }) => {
      qc.setQueryData(queryKeys.roll(roll.id), roll);
      void qc.invalidateQueries({ queryKey: ["rolls"] });
    },
  });
}

// ---------- Companies ----------

export const useFactory = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.factory(id ?? ""),
    queryFn: () => companiesApi.factory(id as string),
    enabled: Boolean(id),
  });

export const useBuyers = (enabled = true) =>
  useQuery({ queryKey: queryKeys.buyers, queryFn: companiesApi.buyers, enabled });

export const useMyCompany = (enabled = true) =>
  useQuery({ queryKey: queryKeys.myCompany, queryFn: companiesApi.myCompany, enabled });

export function useUpdateKyc() {
  const qc = useQueryClient();
  const refreshUser = useAuth((s) => s.refreshUser);
  return useMutation({
    mutationFn: (input: KycUpdate) => companiesApi.updateKyc(input),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.myCompany });
      await refreshUser();
    },
  });
}

export const useKycQueue = (status: Verification | "ALL") =>
  useQuery({ queryKey: queryKeys.kycQueue(status), queryFn: () => companiesApi.kycQueue(status) });

export function useVerifyCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: VerifyInput }) => companiesApi.verify(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["kyc-queue"] }),
  });
}

// ---------- Sourcing requests ----------

export const useSourcingRequests = (status?: SourcingStatus) =>
  useQuery({
    queryKey: queryKeys.sourcingRequests(status),
    queryFn: () => matchingApi.list(status),
    staleTime: 30_000,
  });

export const useSourcingRequest = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.sourcingRequest(id ?? ""),
    queryFn: () => matchingApi.detail(id as string),
    enabled: Boolean(id),
  });

export const useSourcingMatches = (id: string | undefined, enabled = true) =>
  useQuery({
    queryKey: queryKeys.sourcingMatches(id ?? ""),
    queryFn: () => matchingApi.matches(id as string),
    enabled: Boolean(id) && enabled,
  });

export function useCreateSourcingRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SourcingRequestInput) => matchingApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sourcing-requests"] }),
  });
}

export function useCloseSourcingRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fulfilled }: { id: string; fulfilled?: boolean }) =>
      matchingApi.close(id, fulfilled),
    onSuccess: (req) => {
      qc.setQueryData(queryKeys.sourcingRequest(req.id), req);
      void qc.invalidateQueries({ queryKey: ["sourcing-requests"] });
    },
  });
}

// ---------- Sample requests ----------

// ---------- Delivery addresses ----------

export const useAddresses = (enabled = true) =>
  useQuery({ queryKey: ["addresses"], queryFn: companiesApi.addresses, staleTime: 5 * 60_000, enabled });

export function useSaveAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AddressInput }) => companiesApi.saveAddress(id, input),
    // Wait for the fresh list, so the address just saved can be selected at once.
    onSuccess: () => qc.invalidateQueries({ queryKey: ["addresses"] }),
  });
}

export function useDeleteAddress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => companiesApi.deleteAddress(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["addresses"] }),
  });
}

export const useSampleRequests = (params: { status?: SampleStatus; roll?: string } = {}, enabled = true) =>
  useQuery({
    queryKey: ["samples", params.status ?? "ALL", params.roll ?? ""],
    queryFn: () => samplesApi.list(params),
    staleTime: 30_000,
    enabled,
  });

export function useCreateSampleRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SampleRequestInput) => samplesApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["samples"] }),
  });
}

export function useSetSampleStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: SampleStatus; note?: string }) =>
      samplesApi.setStatus(id, status, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["samples"] }),
  });
}

// ---------- Manual payments ----------

export const usePaymentAccounts = (enabled = true) =>
  useQuery({ queryKey: ["payment-accounts"], queryFn: paymentsApi.accounts, staleTime: 5 * 60_000, enabled });

/** Whether bKash/Nagad/card open the live SSLCommerz page (otherwise Send Money + TrxID). */
export function useGatewayLive(): boolean {
  const signedIn = useAuth((s) => s.status === "authenticated");
  return usePaymentAccounts(signedIn).data?.gateway_live ?? false;
}

export function useUpdatePaymentAccounts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<PaymentAccounts>) => paymentsApi.updateAccounts(input),
    onSuccess: (data) => qc.setQueryData(["payment-accounts"], data),
  });
}

export const useOrderPayments = (orderId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: ["order-payments", orderId ?? ""],
    queryFn: () => paymentsApi.forOrder(orderId as string),
    enabled: Boolean(orderId) && enabled,
  });

export function useSubmitPayment(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PaymentSubmitInput) => paymentsApi.submit(orderId, input),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["order-payments", orderId] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: queryKeys.order(orderId) }),
      ]),
  });
}

export function useRecordPayment(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ transactionId, note }: { transactionId: string; note?: string }) =>
      paymentsApi.record(orderId, transactionId, note),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["order-payments", orderId] }),
        qc.invalidateQueries({ queryKey: ["payment-queue"] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: queryKeys.order(orderId) }),
      ]),
  });
}

export const usePaymentQueue = (status?: SubmissionStatus, opts: { refetchInterval?: number } = {}) =>
  useQuery({
    queryKey: ["payment-queue", status ?? "ALL"],
    queryFn: () => paymentsApi.queue(status),
    refetchInterval: opts.refetchInterval,
  });

export function useReviewPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: "VERIFY" | "REJECT"; note?: string }) =>
      paymentsApi.review(id, action, note),
    onSuccess: (sub) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["payment-queue"] }),
        qc.invalidateQueries({ queryKey: ["order-payments", sub.order_id] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: queryKeys.order(sub.order_id) }),
      ]),
  });
}

// ---------- Cart & orders ----------

export function useCredit() {
  const isBuyer = useAuth((s) => s.status === "authenticated" && s.user?.role === "BUYER");
  return useQuery({ queryKey: queryKeys.credit, queryFn: ordersApi.credit, enabled: isBuyer, staleTime: 30_000 });
}

export function useCart() {
  const isBuyer = useAuth((s) => s.status === "authenticated" && s.user?.role === "BUYER");
  return useQuery({ queryKey: queryKeys.cart, queryFn: ordersApi.cart, staleTime: 0, enabled: isBuyer });
}

export function useAddToCart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rollId, yards }: { rollId: string; yards: number }) =>
      ordersApi.addToCart(rollId, yards),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.cart }),
  });
}

export function useRemoveCartItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => ordersApi.removeCartItem(itemId),
    // Optimistic: drop the row immediately, restore it if the server refuses.
    onMutate: async (itemId) => {
      await qc.cancelQueries({ queryKey: queryKeys.cart });
      const previous = qc.getQueryData<Cart>(queryKeys.cart);
      if (previous) {
        qc.setQueryData<Cart>(queryKeys.cart, {
          ...previous,
          items: previous.items.filter((i) => i.id !== itemId),
        });
      }
      return { previous };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.cart, ctx.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.cart }),
  });
}

export function useCheckout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CheckoutInput) => ordersApi.checkout(input),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.cart }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: ["rolls"] }),
        qc.invalidateQueries({ queryKey: ["roll"] }),
        qc.invalidateQueries({ queryKey: queryKeys.credit }),
      ]);
    },
  });
}

export const useOrders = (status?: OrderStatus) =>
  useQuery({ queryKey: queryKeys.orders(status), queryFn: () => ordersApi.list(status), staleTime: 15_000 });

export const useOrder = (id: string | undefined) =>
  useQuery({
    queryKey: queryKeys.order(id ?? ""),
    queryFn: () => ordersApi.detail(id as string),
    enabled: Boolean(id),
    staleTime: 15_000,
  });

export function useUpdateOrderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; status: OrderStatus; notes?: string; location?: string; deliveryBy?: DeliveryBy }) =>
      ordersApi.updateStatus(v.id, v.status, v.notes, v.location, v.deliveryBy),
    onSuccess: (order) => {
      qc.setQueryData(queryKeys.order(order.id), order);
      void qc.invalidateQueries({ queryKey: ["orders"] });
      if (order.status === "CANCELLED") void qc.invalidateQueries({ queryKey: ["rolls"] });
    },
  });
}
