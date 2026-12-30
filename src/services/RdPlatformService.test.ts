import { beforeEach, describe, expect, it, vi } from "vitest";

const httpMock = vi.hoisted(() => ({
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
}));

vi.mock("../infra/Http.ts", () => ({ default: httpMock }));

import RdPlatformService from "./RdPlatformService.ts";

describe("RdPlatformService PR distribution", () => {
    beforeEach(() => {
        httpMock.get.mockReset();
        httpMock.post.mockReset();
        httpMock.patch.mockReset();
        httpMock.delete.mockReset();
    });

    it("按周请求近 3 月数据并映射后端字段", async () => {
        httpMock.get.mockResolvedValue({
            data: {
                summary: { total: 20, merged: 12, merge_rate: 60 },
                points: [
                    { date: "2025-07-21", end_date: "2025-07-27", total: 10, merged: 6 },
                    { date: "2025-07-28", end_date: "2025-08-03", total: 10, merged: 6 },
                ],
            },
        });

        const result = await RdPlatformService.getPrDistribution({ orgId: "7", range: "3m" });

        expect(httpMock.get).toHaveBeenCalledWith("/rd/pr-distribution?org_id=7&range=3m&granularity=week");
        expect(result.points).toEqual([
            { date: "2025-07-21", endDate: "2025-07-27", total: 10, merged: 6 },
            { date: "2025-07-28", endDate: "2025-08-03", total: 10, merged: 6 },
        ]);
        expect(result.summary).toEqual({ total: 20, merged: 12, mergeRate: 60 });
    });

    it("按天请求近 15 天数据并在缺少 end_date 时自动补齐", async () => {
        httpMock.get.mockResolvedValue({
            data: {
                points: [{ date: "2025-10-19", total: 3, merged: 2 }],
            },
        });

        const result = await RdPlatformService.getPrDistribution({ range: "15d" });

        expect(httpMock.get).toHaveBeenCalledWith("/rd/pr-distribution?range=15d&granularity=day");
        expect(result.points).toEqual([{ date: "2025-10-19", endDate: "2025-10-19", total: 3, merged: 2 }]);
        expect(result.summary).toEqual({ total: 3, merged: 2, mergeRate: 66.7 });
    });

    it("兼容 total/merged 与 pr_total/merged_total 两种字段命名", async () => {
        httpMock.get.mockResolvedValue({
            data: {
                list: [
                    { date: "2025-10-18", pr_total: 4, merged_total: 1 },
                    { date: "2025-10-19", total: 2, merged: 2 },
                ],
            },
        });

        const result = await RdPlatformService.getPrDistribution({ range: "15d" });

        expect(result.points).toEqual([
            { date: "2025-10-18", endDate: "2025-10-18", total: 4, merged: 1 },
            { date: "2025-10-19", endDate: "2025-10-19", total: 2, merged: 2 },
        ]);
        expect(result.summary).toEqual({ total: 6, merged: 3, mergeRate: 50 });
    });
});

describe("RdPlatformService ticket collaboration", () => {
    beforeEach(() => {
        httpMock.get.mockReset();
        httpMock.post.mockReset();
        httpMock.patch.mockReset();
        httpMock.delete.mockReset();
    });

    it("评论和活动都请求 /tickets/{type}/{id} 路径并映射分页字段", async () => {
        httpMock.get
            .mockResolvedValueOnce({
                data: {
                    list: [
                        {
                            id: 101,
                            ticket_type: "bug",
                            ticket_id: 42,
                            org_id: 3,
                            content: "评论正文",
                            author: { id: 12, name: "陈屿", avatar: "", role: "developer" },
                            reply_to: {
                                id: 100,
                                content_excerpt: "被回复的内容",
                                author: { id: 8, name: "林晓", avatar: "" },
                            },
                            mentions: [{ user_id: 15, name: "周宁" }],
                            created_at: 1766300000,
                            updated_at: 1766300060,
                            can_edit: true,
                            can_delete: true,
                        },
                    ],
                    total: 21,
                    page: 2,
                    size: 20,
                    has_more: true,
                },
            })
            .mockResolvedValueOnce({
                data: {
                    list: [
                        {
                            id: 501,
                            ticket_type: "bug",
                            ticket_id: 42,
                            org_id: 3,
                            action: "status_changed",
                            field: "status",
                            from_value: "待处理",
                            to_value: "处理中",
                            meta: { from_status: 0, to_status: 1 },
                            actor: { id: 12, name: "陈屿", avatar: "" },
                            created_at: 1766300000,
                        },
                    ],
                    total: 1,
                    page: 1,
                    size: 30,
                    has_more: false,
                },
            });

        const comments = await RdPlatformService.getTicketComments("bug", "42", 2, 20);
        const activities = await RdPlatformService.getTicketActivities("bug", "42", 1, 30);

        expect(httpMock.get).toHaveBeenNthCalledWith(1, "/tickets/bug/42/comments?page=2&size=20");
        expect(httpMock.get).toHaveBeenNthCalledWith(2, "/tickets/bug/42/activities?page=1&size=30");
        expect(comments).toMatchObject({ total: 21, page: 2, size: 20, hasMore: true });
        expect(comments.data[0]).toMatchObject({
            id: "101",
            ticketType: "bug",
            ticketId: "42",
            content: "评论正文",
            edited: true,
            canEdit: true,
            canDelete: true,
            author: { id: "12", name: "陈屿", role: "developer" },
            replyTo: { id: "100", content: "被回复的内容", author: { id: "8", name: "林晓" } },
            mentions: [{ userId: "15", name: "周宁" }],
        });
        expect(comments.data[0]?.createdAt).toBe(new Date(1766300000 * 1000).toISOString());
        expect(activities.data[0]).toMatchObject({
            id: "501",
            action: "status_changed",
            field: "status",
            fromValue: "待处理",
            toValue: "处理中",
            meta: { from_status: 0, to_status: 1 },
        });
    });

    it("发表、编辑、删除评论与切换关注使用 snake_case 请求体", async () => {
        const comment = {
            id: 101,
            content: "新评论",
            author: { id: 12, name: "陈屿", avatar: "" },
            mentions: [],
            created_at: 1766300000,
            can_edit: true,
            can_delete: true,
        };
        httpMock.post.mockResolvedValueOnce({ data: comment }).mockResolvedValueOnce({
            data: { is_watching: true, watcher_count: 3 },
        });
        httpMock.patch.mockResolvedValueOnce({ data: { ...comment, content: "已编辑" } });
        httpMock.delete.mockResolvedValueOnce({ data: { deleted: 1 } }).mockResolvedValueOnce({
            data: { is_watching: false, watcher_count: 2 },
        });

        const created = await RdPlatformService.createTicketComment("bug", "42", {
            content: "新评论",
            replyToId: "100",
            mentionedUserIds: ["8", "15"],
        });
        const updated = await RdPlatformService.updateTicketComment("bug", "42", "101", {
            content: "已编辑",
            mentionedUserIds: ["8"],
        });
        await RdPlatformService.deleteTicketComment("bug", "42", "101");
        const watched = await RdPlatformService.setTicketWatch("bug", "42", true);
        const unwatched = await RdPlatformService.setTicketWatch("bug", "42", false);

        expect(httpMock.post).toHaveBeenNthCalledWith(1, "/tickets/bug/42/comments", {
            content: "新评论",
            reply_to_id: 100,
            mentioned_user_ids: [8, 15],
        });
        expect(httpMock.patch).toHaveBeenCalledWith("/tickets/bug/42/comments/101", {
            content: "已编辑",
            mentioned_user_ids: [8],
        });
        expect(httpMock.delete).toHaveBeenNthCalledWith(1, "/tickets/bug/42/comments/101");
        expect(httpMock.post).toHaveBeenNthCalledWith(2, "/tickets/bug/42/watch", {});
        expect(httpMock.delete).toHaveBeenNthCalledWith(2, "/tickets/bug/42/watch");
        expect(created.id).toBe("101");
        expect(updated?.content).toBe("已编辑");
        expect(watched).toEqual({ isWatching: true, watcherCount: 3 });
        expect(unwatched).toEqual({ isWatching: false, watcherCount: 2 });
    });
});
