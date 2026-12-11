import http from "../infra/Http.ts";

export type FeedbackType = "bug" | "feature" | "other";

export interface HelpFaq {
    id: string;
    q: string;
    a: string;
    cat: string;
}

export interface FeedbackItem {
    id: string;
    type: FeedbackType;
    content: string;
    contact?: string;
    user_id?: string | number;
    user_name?: string;
    user_avatar?: string;
    created_at: number;
}

export interface FeedbackListParams {
    page?: number;
    size?: number;
    type?: string;
}

export interface FeedbackListResponse {
    list: FeedbackItem[];
    total: number;
    page: number;
    size: number;
    has_more: boolean;
}

export class HelpService {
    static async getFaqs(keyword?: string) {
        const params = keyword ? `?keyword=${encodeURIComponent(keyword)}` : "";
        return http.get<HelpFaq[]>(`/help/faqs${params}`, { cacheTtl: 30_000 });
    }

    static async submitFeedback(payload: { type: FeedbackType; content: string; contact?: string }) {
        return http.post("/help/feedback", payload);
    }

    // ----- 管理员接口 -----

    static async getFeedbacks(params?: FeedbackListParams) {
        return http.get<FeedbackListResponse>("/admin/feedback", { params, cacheTtl: 15_000 });
    }

    static async deleteFeedback(id: string) {
        return http.delete(`/admin/feedback/${id}`);
    }

    static async convertFeedback(
        id: string,
        target: "faq" | "requirement" | "bug",
        data: { title: string; content: string; cat?: string; org_id?: string },
    ) {
        return http.post(`/admin/feedback/${id}/conversions`, { target, ...data });
    }

    static async deleteFaq(id: string) {
        return http.delete(`/admin/faqs/${id}`);
    }

    static async updateFaq(id: string, data: { q: string; a: string; cat: string }) {
        return http.put(`/admin/faqs/${id}`, data);
    }
}
