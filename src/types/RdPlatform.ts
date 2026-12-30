// ============================================================
// R&D Platform (研发平台) Type Definitions
// ============================================================

/** 需求 - Requirement */
export interface Requirement {
    id: string;
    title: string;
    description: string;
    priority: "high" | "medium" | "low";
    status: "new" | "developing" | "testing" | "done" | "closed";
    creator: string;
    creatorAvatar?: string;
    assignee: string;
    assigneeAvatar?: string;
    organizationId: string;
    iteration: string;
    category: string;
    source: string;
    isWatching?: boolean;
    watcherCount?: number;
    commentCount?: number;
    createdAt: string;
    updatedAt: string;
}

/** 缺陷 - Bug */
export interface Bug {
    id: string;
    title: string;
    description: string;
    severity: "fatal" | "serious" | "normal" | "minor";
    priority: "urgent" | "high" | "medium" | "low";
    status: "new" | "accepted" | "processing" | "verified" | "closed" | "reopened";
    creator: string;
    creatorAvatar?: string;
    assignee: string;
    assigneeAvatar?: string;
    organizationId: string;
    relatedRequirementId: string;
    module: string;
    stepsToReproduce: string;
    environment: string;
    isWatching?: boolean;
    watcherCount?: number;
    commentCount?: number;
    createdAt: string;
    updatedAt: string;
}

/** 任务 - Task */
export interface Task {
    id: string;
    title: string;
    description: string;
    status: "todo" | "doing" | "done" | "closed";
    priority: "high" | "medium" | "low";
    assignee: string;
    assigneeAvatar?: string;
    creator: string;
    creatorAvatar?: string;
    organizationId: string;
    requirementId: string;
    deadline: string;
    estimatedHours: number;
    isWatching?: boolean;
    watcherCount?: number;
    commentCount?: number;
    createdAt: string;
    updatedAt: string;
}

/** 组织信息（研发平台用） */
export interface RdOrgInfo {
    orgId: string;
    orgName: string;
    /** 用户在该组织中的角色: 1=普通成员 2=报告者 3=开发者 4=研发主管 5=组织管理员 */
    role: number;
}

/** 研发工单类型 */
export type TicketType = "requirement" | "bug" | "task";

/** 工单协作中的成员信息 */
export interface TicketMember {
    id: string;
    name: string;
    avatar?: string;
    role?: string;
}

/** 工单评论引用的被回复评论摘要 */
export interface TicketCommentReply {
    id: string;
    content: string;
    author: TicketMember;
}

/** 工单评论中持久化的被提及用户 */
export interface TicketMention {
    userId: string;
    name: string;
}

/** 工单评论 */
export interface TicketComment {
    id: string;
    ticketType?: TicketType;
    ticketId?: string;
    orgId?: string;
    content: string;
    author: TicketMember;
    replyTo?: TicketCommentReply | null;
    mentions: TicketMention[];
    createdAt: string;
    updatedAt?: string;
    edited?: boolean;
    canEdit: boolean;
    canDelete: boolean;
}

/** 工单活动时间线事件 */
export interface TicketActivity {
    id: string;
    ticketType?: TicketType;
    ticketId?: string;
    orgId?: string;
    action: string;
    field?: string;
    fromValue?: string;
    toValue?: string;
    meta?: Record<string, unknown>;
    actor: TicketMember;
    createdAt: string;
}

/** 工单关注状态 */
export interface TicketWatchState {
    isWatching: boolean;
    watcherCount: number;
}

/** 创建工单评论参数（由服务层转为后端 snake_case 字段） */
export interface TicketCommentPayload {
    content: string;
    replyToId?: string;
    mentionedUserIds?: string[];
}

// OrgRole / OrgPermission 已迁移到 types/Roles.ts，此处 re-export 保持向后兼容
export { OrgRole, OrgPermission } from "./Roles.ts";
export type { OrgRole as OrgRoleType } from "./Roles.ts";

/** 代码审查 - CodeReview */
export interface CodeReview {
    id: string;
    title: string;
    description: string;
    status: "pending" | "reviewing" | "approved" | "rejected" | "closed";
    priority: "high" | "medium" | "low";
    author: string;
    authorAvatar?: string;
    reviewer: string;
    reviewerAvatar?: string;
    organizationId: string;
    repository: string;
    branch: string;
    commitHash: string;
    filesChanged: number;
    linesAdded: number;
    linesDeleted: number;
    createdAt: string;
    updatedAt: string;
}

/** 代码审查筛选参数 */
export interface CodeReviewFilters {
    search: string;
    status: string;
    priority: string;
    page: number;
    pageSize: number;
    organizationIds?: string[];
}

/** 研发平台统计数据 */
export interface RdStats {
    totalRequirements: number;
    openRequirements: number;
    totalBugs: number;
    unresolvedBugs: number;
    totalTasks: number;
    overdueTasks: number;
    totalReviews: number;
    pendingReviews: number;
}

/** 通用分页响应 */
export interface RdTrendPoint {
    date: string;
    requirements: number;
    bugs: number;
    tasks: number;
    completed: number;
    reopened: number;
    reviewPassRate: number;
    cycleTime: number;
}

export interface RdTrendSummary {
    completedTotal: number;
    bugTotal: number;
    avgReviewPassRate: number;
    avgCycleTime: number;
    taskDelta: number;
    cycleDelta: number;
}

export interface RdTrendAnalysisData {
    summary: RdTrendSummary;
    series: RdTrendPoint[];
    workDistribution: {
        requirementDelivery: number;
        bugFix: number;
        rdTask: number;
        codeReview: number;
    };
    teamHealth: {
        throughput: number;
        bugPressure: number;
        reviewEfficiency: number;
        reworkRisk: number;
    };
    insights: Array<{
        title: string;
        content: string;
    }>;
}

export interface RdTrendFilters {
    orgId?: string;
    periodDays: 7 | 30;
    granularity?: "day" | "week" | "month";
}

/** PR 分布统计时间范围：近 15 天（按天）/ 近 3 月（按周） */
export type RdPrDistributionRange = "15d" | "3m";

/** PR 分布统计粒度 */
export type RdPrDistributionGranularity = "day" | "week";

/** PR 分布单个时间桶 */
export interface RdPrDistributionPoint {
    /** 桶起始日期 YYYY-MM-DD */
    date: string;
    /** 桶结束日期 YYYY-MM-DD（按周时为周日） */
    endDate: string;
    /** 该桶内创建的 PR 数量 */
    total: number;
    /** 该桶内创建且已合入的 PR 数量 */
    merged: number;
}

/** PR 分布汇总 */
export interface RdPrDistributionSummary {
    total: number;
    merged: number;
    /** 合入率，0-100 */
    mergeRate: number;
}

/** PR 分布数据 */
export interface RdPrDistributionData {
    range: RdPrDistributionRange;
    granularity: RdPrDistributionGranularity;
    points: RdPrDistributionPoint[];
    summary: RdPrDistributionSummary;
}

export interface RdPrDistributionFilters {
    orgId?: string;
    range: RdPrDistributionRange;
    granularity?: RdPrDistributionGranularity;
}

export interface PaginatedResponse<T> {
    data: T[];
    total: number;
    page?: number;
    size?: number;
    hasMore?: boolean;
}

/** 需求筛选参数 */
export interface RequirementFilters {
    search: string;
    status: string;
    priority: string;
    page: number;
    pageSize: number;
    organizationIds?: string[];
}

/** 缺陷筛选参数 */
export interface BugFilters {
    search: string;
    status: string;
    severity: string;
    priority: string;
    page: number;
    pageSize: number;
    organizationIds?: string[];
}

/** 任务筛选参数 */
export interface TaskFilters {
    search: string;
    status: string;
    priority: string;
    assignee: string;
    page: number;
    pageSize: number;
    organizationIds?: string[];
}
