import http from "../infra/Http.ts";

export type SubscriptionStatus = "pending" | "subscribed";

export interface SubscriptionResult {
    status: SubscriptionStatus;
}

interface SubscriptionDto {
    status?: string;
}

export class SubscriptionService {
    /**
     * 提交邮件订阅。
     * pending 表示需要用户点击确认邮件，subscribed 表示已直接生效。
     */
    static async subscribe(email: string, source?: string): Promise<SubscriptionResult> {
        const response = await http.post<SubscriptionDto>("/subscriptions", {
            email,
            ...(source ? { source } : {}),
        });
        const status = response.data?.status === "subscribed" ? "subscribed" : "pending";
        return { status };
    }
}

export default SubscriptionService;
