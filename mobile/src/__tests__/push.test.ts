import type { NotificationResponse } from "expo-notifications";

import { notificationUrl } from "@/lib/push";

const tap = (data: unknown) =>
  ({ notification: { request: { content: { data } } } }) as unknown as NotificationResponse;

describe("notificationUrl", () => {
  it("opens in-app paths only", () => {
    expect(notificationUrl(tap({ url: "/order/abc" }))).toBe("/order/abc");
    expect(notificationUrl(tap({ url: "https://evil.example" }))).toBeNull();
    expect(notificationUrl(tap({}))).toBeNull();
    expect(notificationUrl(null)).toBeNull();
  });
});
