// ============================================================
// R&D Platform Service — Real API calls
// ============================================================

import http from "../infra/Http.ts";
import i18n from "@/i18n";
import type {
    Requirement,
    Bug,
    Task,
    RdStats,
    PaginatedResponse,
    RequirementFilters,
    BugFilters,
    TaskFilters,
    RdTrendAnalysisData,
    RdTrendFilters,
    RdPrDistributionData,
    RdPrDistributionFilters,
    RdPrDistributionGranularity,
    RdPrDistributionPoint,
    RdPrDistributionRange,
    TicketType,
    TicketComment,
    TicketActivity,
    TicketCommentPayload,
    TicketWatchState,
} from "../types/RdPlatform.ts";

// ---------------------------------------------------------------------------
// Helpers — transform backend ↔ frontend format
// ---------------------------------------------------------------------------

const BASE = "/rd";

/** Unix timestamp (seconds) → ISO string */
function tsToISO(ts: number): string {
    return new Date(ts * 1000).toISOString();
}

/** 后端时间（秒或毫秒时间戳 / ISO 字符串）→ ISO 字符串 */
function valueToISO(value: unknown): string {
    if (typeof value === "number") {
        return new Date(value < 1_000_000_000_000 ? value * 1000 : value).toISOString();
    }
    return typeof value === "string" ? value : "";
}

/** 工单类型 → 协作接口路径（评论、活动、关注统一挂在 /tickets 下） */
function ticketResource(type: TicketType): string {
    return `tickets/${type}`;
}

function mapTicketComment(raw: any): TicketComment {
    const reply = raw.reply_to;
    const rawAuthor = raw.author || {};
    const author = {
        id: String(rawAuthor.id ?? raw.user_id ?? ""),
        name: rawAuthor.name ?? raw.user_name ?? "",
        avatar: rawAuthor.avatar ?? raw.user_avatar ?? "",
        role: rawAuthor.role,
    };
    const createdAt = valueToISO(raw.created_at);
    const updatedAt = valueToISO(raw.updated_at);
    const rawMentions = Array.isArray(raw.mentions)
        ? raw.mentions
        : Array.isArray(raw.mention_user_ids)
          ? raw.mention_user_ids.map((userId: unknown) => ({ user_id: userId, name: "" }))
          : [];
    return {
        id: String(raw.id ?? ""),
        ticketType: raw.ticket_type,
        ticketId: raw.ticket_id !== undefined && raw.ticket_id !== null ? String(raw.ticket_id) : undefined,
        orgId: raw.org_id !== undefined && raw.org_id !== null ? String(raw.org_id) : undefined,
        content: raw.content || "",
        author,
        createdAt,
        updatedAt,
        edited: raw.edited !== undefined ? Boolean(raw.edited) : Boolean(updatedAt && createdAt && updatedAt !== createdAt),
        replyTo: reply
            ? {
                  id: String(reply.id ?? ""),
                  content: reply.content_excerpt ?? reply.content ?? "",
                  author: {
                      id: String(reply.author?.id ?? reply.user_id ?? ""),
                      name: reply.author?.name ?? reply.user_name ?? "",
                      avatar: reply.author?.avatar ?? reply.user_avatar ?? "",
                  },
              }
            : null,
        mentions: rawMentions.map((item: any) => ({
            userId: String(item.user_id ?? item.id ?? ""),
            name: item.name ?? "",
        })),
        canEdit: Boolean(raw.can_edit),
        canDelete: Boolean(raw.can_delete),
    };
}

function mapTicketActivity(raw: any): TicketActivity {
    const rawActor = raw.actor || {};
    return {
        id: String(raw.id ?? ""),
        ticketType: raw.ticket_type,
        ticketId: raw.ticket_id !== undefined && raw.ticket_id !== null ? String(raw.ticket_id) : undefined,
        orgId: raw.org_id !== undefined && raw.org_id !== null ? String(raw.org_id) : undefined,
        action: raw.action || "",
        field: raw.field || undefined,
        fromValue: raw.from_value !== undefined && raw.from_value !== null ? String(raw.from_value) : undefined,
        toValue: raw.to_value !== undefined && raw.to_value !== null ? String(raw.to_value) : undefined,
        meta: raw.meta && typeof raw.meta === "object" ? raw.meta : undefined,
        actor: {
            id: String(rawActor.id ?? raw.user_id ?? ""),
            name: rawActor.name ?? raw.user_name ?? "",
            avatar: rawActor.avatar ?? raw.user_avatar ?? "",
        },
        createdAt: valueToISO(raw.created_at ?? raw.create_time),
    };
}

/** Date string "YYYY-MM-DD" → Unix timestamp (seconds) */
function dateToUnix(dateStr: string): number {
    if (!dateStr) {
        return 0;
    }
    return Math.floor(new Date(dateStr + "T00:00:00").getTime() / 1000);
}

/** Backend item → frontend Requirement */
function mapRequirement(raw: any): Requirement {
    return {
        id: String(raw.id),
        title: raw.title || "",
        description: raw.description || "",
        priority: raw.priority || "medium",
        status: raw.status || "new",
        creator: raw.creator || "",
        creatorAvatar: raw.creator_avatar || "",
        assignee: raw.assignee || "",
        assigneeAvatar: raw.assignee_avatar || "",
        organizationId: String(raw.org_id ?? ""),
        iteration: raw.iteration || "",
        category: raw.category || "",
        source: raw.source || "",
        isWatching: Boolean(raw.is_watching),
        watcherCount: Number(raw.watcher_count) || 0,
        commentCount: Number(raw.comment_count) || 0,
        createdAt: typeof raw.created_at === "number" ? tsToISO(raw.created_at) : raw.created_at || "",
        updatedAt: typeof raw.updated_at === "number" ? tsToISO(raw.updated_at) : raw.updated_at || "",
    };
}

/** Backend item → frontend Bug */
function mapBug(raw: any): Bug {
    return {
        id: String(raw.id),
        title: raw.title || "",
        description: raw.description || "",
        severity: raw.severity || "normal",
        priority: raw.priority || "high",
        status: raw.status || "new",
        creator: raw.creator || "",
        creatorAvatar: raw.creator_avatar || "",
        assignee: raw.assignee || "",
        assigneeAvatar: raw.assignee_avatar || "",
        organizationId: String(raw.org_id ?? ""),
        relatedRequirementId: String(raw.related_requirement_id ?? ""),
        module: raw.module || "",
        stepsToReproduce: raw.steps_to_reproduce || "",
        environment: raw.environment || "",
        isWatching: Boolean(raw.is_watching),
        watcherCount: Number(raw.watcher_count) || 0,
        commentCount: Number(raw.comment_count) || 0,
        createdAt: typeof raw.created_at === "number" ? tsToISO(raw.created_at) : raw.created_at || "",
        updatedAt: typeof raw.updated_at === "number" ? tsToISO(raw.updated_at) : raw.updated_at || "",
    };
}

/** Backend item → frontend Task */
function mapTask(raw: any): Task {
    return {
        id: String(raw.id),
        title: raw.title || "",
        description: raw.description || "",
        status: raw.status || "todo",
        priority: raw.priority || "medium",
        assignee: raw.assignee || "",
        assigneeAvatar: raw.assignee_avatar || "",
        creator: raw.creator || "",
        creatorAvatar: raw.creator_avatar || "",
        organizationId: String(raw.org_id ?? ""),
        requirementId: String(raw.requirement_id ?? ""),
        deadline: raw.deadline
            ? typeof raw.deadline === "number"
                ? `${new Date(raw.deadline * 1000).getFullYear()}-${String(new Date(raw.deadline * 1000).getMonth() + 1).padStart(2, "0")}-${String(new Date(raw.deadline * 1000).getDate()).padStart(2, "0")}`
                : raw.deadline
            : "",
        estimatedHours: Number(raw.estimated_hours) || 0,
        isWatching: Boolean(raw.is_watching),
        watcherCount: Number(raw.watcher_count) || 0,
        commentCount: Number(raw.comment_count) || 0,
        createdAt: typeof raw.created_at === "number" ? tsToISO(raw.created_at) : raw.created_at || "",
        updatedAt: typeof raw.updated_at === "number" ? tsToISO(raw.updated_at) : raw.updated_at || "",
    };
}

/** Frontend filter org_ids → query string org_id (取第一个，单选筛选用) */
function orgIdParam(organizationIds?: string[]): string {
    if (!organizationIds || organizationIds.length === 0) {
        return "";
    }
    return organizationIds[0];
}

/** Build query string from filters */
function toQuery(params: Record<string, any>): string {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(params)) {
        if (v === undefined || v === null || v === "") {
            continue;
        }
        parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
    return parts.length > 0 ? "?" + parts.join("&") : "";
}

/** 后端趋势响应 → 前端 RdTrendAnalysisData */
function mapTrendResponse(raw: any): RdTrendAnalysisData {
    const s = raw.summary || {};
    const series = (raw.series || []).map((item: any) => ({
        date: item.date || "",
        requirements: item.requirements ?? 0,
        bugs: item.bugs ?? 0,
        tasks: item.tasks ?? 0,
        completed: item.completed ?? 0,
        reopened: item.reopened ?? 0,
        reviewPassRate: item.review_pass_rate ?? 0,
        cycleTime: item.cycle_time ?? 0,
    }));
    const wd = raw.work_distribution || {};
    const th = raw.team_health || {};

    // insights 为空时使用 mock
    const insights =
        raw.insights && raw.insights.length > 0
            ? raw.insights
            : [
                  {
                      title: i18n.t("rd:trend.defaultInsightDeliveryTitle"),
                      content: i18n.t("rd:trend.defaultInsightDeliveryContent"),
                  },
                  {
                      title: i18n.t("rd:trend.defaultInsightQualityTitle"),
                      content: i18n.t("rd:trend.defaultInsightQualityContent"),
                  },
                  {
                      title: i18n.t("rd:trend.defaultInsightResourceTitle"),
                      content: i18n.t("rd:trend.defaultInsightResourceContent"),
                  },
              ];

    return {
        summary: {
            completedTotal: s.completed_total ?? 0,
            bugTotal: s.bug_total ?? 0,
            avgReviewPassRate: s.avg_review_pass_rate ?? 0,
            avgCycleTime: s.avg_cycle_time ?? 0,
            taskDelta: s.task_delta ?? 0,
            cycleDelta: s.cycle_delta ?? 0,
        },
        series,
        workDistribution: {
            requirementDelivery: wd.requirement_delivery ?? wd.requirements ?? 0,
            bugFix: wd.bug_fix ?? wd.bugs ?? 0,
            rdTask: wd.rd_task ?? wd.tasks ?? 0,
            codeReview: wd.code_review ?? 0,
        },
        teamHealth: {
            throughput: th.throughput ?? 0,
            bugPressure: th.bug_pressure ?? 0,
            reviewEfficiency: th.review_efficiency ?? 0,
            reworkRisk: th.rework_risk ?? 0,
        },
        insights,
    };
}

/** 补零为两位字符串 */
function pad2(value: number): string {
    return String(value).padStart(2, "0");
}

/** 从后端日期字符串中提取 YYYY-MM-DD，避免时区偏移 */
function normalizeDate(value: unknown): string {
    if (typeof value !== "string") {
        return "";
    }
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[1]}-${match[2]}-${match[3]}` : "";
}

/** "YYYY-MM-DD" 增加天数（使用 UTC 规避时区与夏令时问题） */
function addDays(dateStr: string, days: number): string {
    const parts = dateStr.split("-").map((item) => Number(item));
    if (parts.length !== 3 || parts.some((item) => Number.isNaN(item))) {
        return dateStr;
    }
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** 安全转换为有限数字 */
function toFiniteNumber(value: unknown, fallback = 0): number {
    const num = typeof value === "number" ? value : Number(value);
    return Number.isFinite(num) ? num : fallback;
}

/** 保留一位小数 */
function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

/** 后端 PR 分布响应 → 前端 RdPrDistributionData */
function mapPrDistributionResponse(
    raw: any,
    range: RdPrDistributionRange,
    granularity: RdPrDistributionGranularity,
): RdPrDistributionData {
    const rawPoints = Array.isArray(raw) ? raw : Array.isArray(raw?.points) ? raw.points : Array.isArray(raw?.list) ? raw.list : [];
    const buckets = new Map<string, RdPrDistributionPoint>();

    for (const item of rawPoints) {
        const date = normalizeDate(item?.date ?? item?.start_date ?? item?.bucket_start);
        if (!date) {
            continue;
        }
        const total = Math.max(0, Math.round(toFiniteNumber(item?.total ?? item?.pr_total ?? item?.count)));
        const merged = Math.max(
            0,
            Math.round(toFiniteNumber(item?.merged ?? item?.merged_total ?? item?.effective ?? item?.merged_count)),
        );
        const endDate = normalizeDate(item?.end_date) || addDays(date, granularity === "week" ? 6 : 0);
        const prev = buckets.get(date);
        if (prev) {
            prev.total += total;
            prev.merged += merged;
            if (endDate > prev.endDate) {
                prev.endDate = endDate;
            }
        } else {
            buckets.set(date, { date, endDate, total, merged });
        }
    }

    const points = Array.from(buckets.values()).sort((a, b) => a.date.localeCompare(b.date));
    const summaryRaw = raw?.summary ?? {};
    const total = Math.max(
        0,
        Math.round(
            toFiniteNumber(
                summaryRaw.total ?? summaryRaw.pr_total,
                points.reduce((sum, item) => sum + item.total, 0),
            ),
        ),
    );
    const merged = Math.max(
        0,
        Math.round(
            toFiniteNumber(
                summaryRaw.merged ?? summaryRaw.merged_total ?? summaryRaw.effective,
                points.reduce((sum, item) => sum + item.merged, 0),
            ),
        ),
    );
    const mergeRateRaw = summaryRaw.merge_rate ?? summaryRaw.mergeRate;
    const mergeRate =
        mergeRateRaw === undefined || mergeRateRaw === null
            ? total > 0
                ? round1((merged * 100) / total)
                : 0
            : Math.min(100, Math.max(0, round1(toFiniteNumber(mergeRateRaw))));

    return {
        range,
        granularity,
        points,
        summary: { total, merged, mergeRate },
    };
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class RdPlatformService {
    // -- Stats ----------------------------------------------------------------

    static async getStats(organizationIds?: string[]): Promise<RdStats> {
        const q = toQuery({ org_id: orgIdParam(organizationIds) });
        const res = await http.get<any>(`${BASE}/stats${q}`);
        const d = res.data;
        return {
            totalRequirements: d.total_requirements ?? 0,
            openRequirements: d.open_requirements ?? 0,
            totalBugs: d.total_bugs ?? 0,
            unresolvedBugs: d.unresolved_bugs ?? 0,
            totalTasks: d.total_tasks ?? 0,
            overdueTasks: d.overdue_tasks ?? 0,
            totalReviews: d.total_reviews ?? 0,
            pendingReviews: d.pending_reviews ?? 0,
        };
    }

    static async getTrends(filters: RdTrendFilters): Promise<RdTrendAnalysisData> {
        const q = toQuery({
            org_id: filters.orgId,
            period_days: filters.periodDays,
            granularity: filters.granularity || "day",
        });
        const res = await http.get<any>(`${BASE}/trends${q}`);
        return mapTrendResponse(res.data);
    }

    /**
     * 获取 PR 分布（近 15 天按天 / 近 3 月按周）
     *
     * 后端接口：GET /rd/pr-distribution?org_id=&range=15d|3m&granularity=day|week
     */
    static async getPrDistribution(filters: RdPrDistributionFilters): Promise<RdPrDistributionData> {
        const granularity = filters.granularity || (filters.range === "3m" ? "week" : "day");
        const q = toQuery({
            org_id: filters.orgId,
            range: filters.range,
            granularity,
        });
        const res = await http.get<any>(`${BASE}/pr-distribution${q}`);
        return mapPrDistributionResponse(res.data, filters.range, granularity);
    }

    // -- Requirements ---------------------------------------------------------

    static async getRequirements(filters: Partial<RequirementFilters> = {}): Promise<PaginatedResponse<Requirement>> {
        const q = toQuery({
            page: filters.page,
            size: filters.pageSize,
            org_id: orgIdParam(filters.organizationIds),
            search: filters.search,
            status: filters.status,
            priority: filters.priority,
        });
        const res = await http.get<any>(`/requirements${q}`);
        return {
            data: (res.data.list || []).map(mapRequirement),
            total: res.data.total ?? 0,
        };
    }

    static async getRequirementById(id: string): Promise<Requirement | null> {
        const res = await http.get<any>(`/requirements/${id}`);
        if (!res.data) {
            return null;
        }
        return mapRequirement(res.data);
    }

    static async createRequirement(params: Omit<Requirement, "id" | "createdAt" | "updatedAt">): Promise<Requirement> {
        const body = {
            title: params.title,
            description: params.description,
            priority: params.priority,
            status: params.status || "new",
            org_id: Number(params.organizationId) || 0,
            assignee: params.assignee,
            creator: params.creator,
            assignee_id: params.assignee || "",
            iteration: params.iteration,
            category: params.category,
            source: params.source,
        };
        const res = await http.post<any>("/requirements", body);
        return mapRequirement(res.data);
    }

    static async updateRequirement(
        id: string,
        params: Partial<Omit<Requirement, "id" | "createdAt" | "updatedAt">>,
    ): Promise<Requirement | null> {
        const body: Record<string, any> = { id: Number(id) };
        if (params.title !== undefined) {
            body.title = params.title;
        }
        if (params.description !== undefined) {
            body.description = params.description;
        }
        if (params.priority !== undefined) {
            body.priority = params.priority;
        }
        if (params.status !== undefined) {
            body.status = params.status;
        }
        if (params.assignee !== undefined) {
            body.assignee = params.assignee;
            body.assignee_id = params.assignee;
        }
        if (params.organizationId !== undefined) {
            body.org_id = Number(params.organizationId);
        }
        if (params.iteration !== undefined) {
            body.iteration = params.iteration;
        }
        if (params.category !== undefined) {
            body.category = params.category;
        }
        if (params.source !== undefined) {
            body.source = params.source;
        }

        const res = await http.put<any>(`/requirements/${id}`, body);
        if (!res.data) {
            return null;
        }
        return mapRequirement(res.data);
    }

    static async deleteRequirement(id: string, orgId?: string): Promise<boolean> {
        const res = await http.delete<any>(`/requirements/${id}?org_id=${Number(orgId) || 0}`);
        return res.errno === 0 || (res as any).success;
    }

    // -- Bugs -----------------------------------------------------------------

    static async getBugs(filters: Partial<BugFilters> = {}): Promise<PaginatedResponse<Bug>> {
        const q = toQuery({
            page: filters.page,
            size: filters.pageSize,
            org_id: orgIdParam(filters.organizationIds),
            search: filters.search,
            status: filters.status,
            severity: filters.severity,
            priority: filters.priority,
        });
        const res = await http.get<any>(`/bugs${q}`);
        return {
            data: (res.data.list || []).map(mapBug),
            total: res.data.total ?? 0,
        };
    }

    static async getBugById(id: string): Promise<Bug | null> {
        const res = await http.get<any>(`/bugs/${id}`);
        if (!res.data) {
            return null;
        }
        return mapBug(res.data);
    }

    static async createBug(params: Omit<Bug, "id" | "createdAt" | "updatedAt">): Promise<Bug> {
        const body = {
            title: params.title,
            description: params.description,
            severity: params.severity,
            priority: params.priority,
            status: params.status || "new",
            org_id: Number(params.organizationId) || 0,
            assignee: params.assignee,
            creator: params.creator,
            assignee_id: params.assignee || "",
            related_requirement_id: params.relatedRequirementId || "",
            module: params.module,
            steps_to_reproduce: params.stepsToReproduce,
            environment: params.environment,
        };
        const res = await http.post<any>("/bugs", body);
        return mapBug(res.data);
    }

    static async updateBug(id: string, params: Partial<Omit<Bug, "id" | "createdAt" | "updatedAt">>): Promise<Bug | null> {
        const body: Record<string, any> = { id: Number(id) };
        if (params.title !== undefined) {
            body.title = params.title;
        }
        if (params.description !== undefined) {
            body.description = params.description;
        }
        if (params.severity !== undefined) {
            body.severity = params.severity;
        }
        if (params.priority !== undefined) {
            body.priority = params.priority;
        }
        if (params.status !== undefined) {
            body.status = params.status;
        }
        if (params.assignee !== undefined) {
            body.assignee = params.assignee;
            body.assignee_id = params.assignee;
        }
        if (params.organizationId !== undefined) {
            body.org_id = Number(params.organizationId);
        }
        if (params.relatedRequirementId !== undefined) {
            body.related_requirement_id = params.relatedRequirementId;
        }
        if (params.module !== undefined) {
            body.module = params.module;
        }
        if (params.stepsToReproduce !== undefined) {
            body.steps_to_reproduce = params.stepsToReproduce;
        }
        if (params.environment !== undefined) {
            body.environment = params.environment;
        }

        const res = await http.put<any>(`/bugs/${id}`, body);
        if (!res.data) {
            return null;
        }
        return mapBug(res.data);
    }

    static async deleteBug(id: string, orgId?: string): Promise<boolean> {
        const res = await http.delete<any>(`/bugs/${id}?org_id=${Number(orgId) || 0}`);
        return res.errno === 0 || (res as any).success;
    }

    // -- Tasks ----------------------------------------------------------------

    static async getTasks(filters: Partial<TaskFilters> = {}): Promise<PaginatedResponse<Task>> {
        const q = toQuery({
            page: filters.page,
            size: filters.pageSize,
            org_id: orgIdParam(filters.organizationIds),
            search: filters.search,
            status: filters.status,
            priority: filters.priority,
            assignee_id: filters.assignee || undefined,
        });
        const res = await http.get<any>(`/tasks${q}`);
        return {
            data: (res.data.list || []).map(mapTask),
            total: res.data.total ?? 0,
        };
    }

    static async getTaskById(id: string): Promise<Task | null> {
        const res = await http.get<any>(`/tasks/${id}`);
        if (!res.data) {
            return null;
        }
        return mapTask(res.data);
    }

    static async createTask(params: Omit<Task, "id" | "createdAt" | "updatedAt">): Promise<Task> {
        const body = {
            title: params.title,
            description: params.description,
            priority: params.priority,
            status: params.status || "todo",
            org_id: Number(params.organizationId) || 0,
            assignee: params.assignee,
            creator: params.creator,
            assignee_id: params.assignee || "",
            requirement_id: params.requirementId || "",
            deadline: dateToUnix(params.deadline || ""),
            estimated_hours: params.estimatedHours,
        };
        const res = await http.post<any>("/tasks", body);
        return mapTask(res.data);
    }

    static async updateTask(id: string, params: Partial<Omit<Task, "id" | "createdAt" | "updatedAt">>): Promise<Task | null> {
        const body: Record<string, any> = { id: Number(id) };
        if (params.title !== undefined) {
            body.title = params.title;
        }
        if (params.description !== undefined) {
            body.description = params.description;
        }
        if (params.status !== undefined) {
            body.status = params.status;
        }
        if (params.priority !== undefined) {
            body.priority = params.priority;
        }
        if (params.assignee !== undefined) {
            body.assignee = params.assignee;
            body.assignee_id = params.assignee;
        }
        if (params.organizationId !== undefined) {
            body.org_id = Number(params.organizationId);
        }
        if (params.requirementId !== undefined) {
            body.requirement_id = params.requirementId;
        }
        if (params.deadline !== undefined) {
            body.deadline = dateToUnix(params.deadline || "");
        }
        if (params.estimatedHours !== undefined) {
            body.estimated_hours = params.estimatedHours;
        }

        const res = await http.put<any>(`/tasks/${id}`, body);
        if (!res.data) {
            return null;
        }
        return mapTask(res.data);
    }

    static async deleteTask(id: string, orgId?: string): Promise<boolean> {
        const res = await http.delete<any>(`/tasks/${id}?org_id=${Number(orgId) || 0}`);
        return res.errno === 0 || (res as any).success;
    }

    // -- Ticket collaboration ------------------------------------------------

    static async getTicketComments(type: TicketType, id: string, page = 1, size = 20): Promise<PaginatedResponse<TicketComment>> {
        const res = await http.get<any>(`/${ticketResource(type)}/${id}/comments${toQuery({ page, size })}`);
        const payload = res.data || {};
        const list = Array.isArray(payload) ? payload : (payload.list ?? []);
        return {
            data: Array.isArray(list) ? list.map(mapTicketComment) : [],
            total: Number(payload.total ?? list.length) || 0,
            page: Number(payload.page ?? page) || page,
            size: Number(payload.size ?? size) || size,
            hasMore: Boolean(payload.has_more),
        };
    }

    static async getTicketActivities(type: TicketType, id: string, page = 1, size = 30): Promise<PaginatedResponse<TicketActivity>> {
        const res = await http.get<any>(`/${ticketResource(type)}/${id}/activities${toQuery({ page, size })}`);
        const payload = res.data || {};
        const list = Array.isArray(payload) ? payload : (payload.list ?? []);
        return {
            data: Array.isArray(list) ? list.map(mapTicketActivity) : [],
            total: Number(payload.total ?? list.length) || 0,
            page: Number(payload.page ?? page) || page,
            size: Number(payload.size ?? size) || size,
            hasMore: Boolean(payload.has_more),
        };
    }

    static async createTicketComment(type: TicketType, id: string, payload: TicketCommentPayload): Promise<TicketComment> {
        const body: Record<string, any> = { content: payload.content };
        if (payload.replyToId) {
            body.reply_to_id = Number(payload.replyToId) || 0;
        }
        if (payload.mentionedUserIds !== undefined) {
            body.mentioned_user_ids = payload.mentionedUserIds
                .map((userId) => Number(userId))
                .filter((userId) => Number.isInteger(userId) && userId > 0);
        }
        const res = await http.post<any>(`/${ticketResource(type)}/${id}/comments`, body);
        return mapTicketComment(res.data);
    }

    static async updateTicketComment(
        type: TicketType,
        id: string,
        commentId: string,
        payload: { content: string; mentionedUserIds?: string[] },
    ): Promise<TicketComment | null> {
        const body: Record<string, any> = { content: payload.content };
        if (payload.mentionedUserIds !== undefined) {
            body.mentioned_user_ids = payload.mentionedUserIds
                .map((userId) => Number(userId))
                .filter((userId) => Number.isInteger(userId) && userId > 0);
        }
        const res = await http.patch<any>(`/${ticketResource(type)}/${id}/comments/${commentId}`, body);
        return res.data ? mapTicketComment(res.data) : null;
    }

    static async deleteTicketComment(type: TicketType, id: string, commentId: string): Promise<void> {
        await http.delete<any>(`/${ticketResource(type)}/${id}/comments/${commentId}`);
    }

    static async setTicketWatch(type: TicketType, id: string, watching: boolean): Promise<TicketWatchState> {
        const res = watching
            ? await http.post<any>(`/${ticketResource(type)}/${id}/watch`, {})
            : await http.delete<any>(`/${ticketResource(type)}/${id}/watch`);
        const data = res.data || {};
        return {
            isWatching: Boolean(data.is_watching),
            watcherCount: Number(data.watcher_count) || 0,
        };
    }

    // -- Organizations (R&D platform) ----------------------------------------

    static async getOrgMembers(orgId: string): Promise<{ userId: string; name: string; role: number; avatar?: string }[]> {
        const res = await http.get<any>(`/rd/organizations/${orgId}/members`);
        const list = res.data?.list || [];
        if (!Array.isArray(list)) {
            return [];
        }
        return list.map((item: any) => ({
            userId: String(item.user_id ?? item.id ?? ""),
            name: item.name || "",
            role: Number(item.role) || 1,
            avatar: item.avatar || "",
        }));
    }

    static async getMyOrganizations(): Promise<{ orgId: string; orgName: string; role: number }[]> {
        const res = await http.get<any>(`${BASE}/organizations`);
        const list = res.data?.list || res.data || [];
        if (!Array.isArray(list)) {
            return [];
        }
        return list.map((item: any) => ({
            orgId: String(item.org_id ?? item.id),
            orgName: item.org_name || item.name || "",
            role: Number(item.role) || 1,
        }));
    }

    // -- My Tickets -----------------------------------------------------------

    static async getMyTickets(params: {
        type: "requirement" | "bug" | "task";
        page?: number;
        pageSize?: number;
        search?: string;
        status?: string;
        orgId?: string;
    }): Promise<PaginatedResponse<Requirement | Bug | Task>> {
        const q = toQuery({
            type: params.type,
            page: params.page,
            size: params.pageSize,
            search: params.search,
            status: params.status,
            org_id: params.orgId,
        });
        const res = await http.get<any>(`/users/me/tickets${q}`);
        const d = res.data || {};
        const list =
            params.type === "requirement"
                ? (d.list || []).map(mapRequirement)
                : params.type === "bug"
                  ? (d.list || []).map(mapBug)
                  : (d.list || []).map(mapTask);
        return { data: list, total: d.total ?? 0 };
    }

    // -- Access Control -------------------------------------------------------

    static async checkAccess(): Promise<{ canAccess: boolean; reason?: string }> {
        // 研发入口检查可能先于 /user/info 完成，匿名时不要触发全局会话失效跳转
        const res = await http.get<any>("/rd/access", { skipSessionInvalidation: true });
        const d = res.data;
        return {
            canAccess: d?.can_access === "1",
            reason: d?.reason,
        };
    }
}

export default RdPlatformService;
