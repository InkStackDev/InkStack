import React, { useState, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
    FaBellSlash,
    FaComment,
    FaHeart,
    FaUserPlus,
    FaBullhorn,
    FaNewspaper,
    FaUserShield,
    FaUserClock,
    FaUserCheck,
    FaUserTimes,
    FaUserMinus,
    FaFileUpload,
    FaClipboardCheck,
    FaBan,
    FaCheckDouble,
    FaCog,
    FaClipboardList,
    FaBug,
    FaTasks,
} from "react-icons/fa";
import NotificationService from "@/services/NotificationService.ts";
import { isRead, markRead, markAllRead, subscribe, setUnreadCount } from "@/utils/NotificationState.ts";
import {
    getSettings,
    getEnabledTypes,
    setTypeEnabled,
    subscribe as subscribeSettings,
    type NotifType,
} from "@/utils/NotificationSettingsState.ts";
import { sessionWS } from "@/services/WsInstances.ts";
import CustomSelect from "@/components/customSelect/CustomSelect";
import Modal from "@/components/modal/Modal";
import Switch from "@/components/switch/Switch";
import type { SelectOption } from "@/types";
import type { Notification as NotificationItem } from "@/types/Notification.ts";
import { resolveBackendMessage } from "@/utils/AppConfig.ts";
import styles from "../PersonalCenter.module.css";

const TYPE_ICON_MAP: Record<string, { icon: React.ReactNode; className: string }> = {
    system: { icon: <FaBullhorn />, className: styles.notifIconSystem },
    comment: { icon: <FaComment />, className: styles.notifIconComment },
    reply: { icon: <FaComment />, className: styles.notifIconComment },
    praise: { icon: <FaHeart />, className: styles.notifIconLike },
    follow: { icon: <FaUserPlus />, className: styles.notifIconFollow },
    article: { icon: <FaNewspaper />, className: styles.notifIconArticle },
    org_role_change: { icon: <FaUserShield />, className: styles.notifIconOrgRoleChange },
    org_join_request: { icon: <FaUserClock />, className: styles.notifIconOrgJoinRequest },
    org_join_approved: { icon: <FaUserCheck />, className: styles.notifIconOrgJoinApproved },
    org_join_rejected: { icon: <FaUserTimes />, className: styles.notifIconOrgJoinRejected },
    org_member_kicked: { icon: <FaUserMinus />, className: styles.notifIconOrgMemberKicked },
    article_review_request: { icon: <FaFileUpload />, className: styles.notifIconArticleReviewRequest },
    article_review_approved: { icon: <FaClipboardCheck />, className: styles.notifIconArticleReviewApproved },
    article_review_rejected: { icon: <FaBan />, className: styles.notifIconArticleReviewRejected },
    comment_approved: { icon: <FaClipboardCheck />, className: styles.notifIconArticleReviewApproved },
    comment_rejected: { icon: <FaBan />, className: styles.notifIconArticleReviewRejected },
    comment_spam: { icon: <FaBan />, className: styles.notifIconArticleReviewRejected },
    comment_admin_deleted: { icon: <FaUserMinus />, className: styles.notifIconOrgMemberKicked },
    requirement_assigned: { icon: <FaClipboardList />, className: styles.notifIconRequirementAssigned },
    bug_assigned: { icon: <FaBug />, className: styles.notifIconBugAssigned },
    task_assigned: { icon: <FaTasks />, className: styles.notifIconTaskAssigned },
    ticket_comment: { icon: <FaComment />, className: styles.notifIconComment },
    ticket_mention: { icon: <FaComment />, className: styles.notifIconComment },
    ticket_status_changed: { icon: <FaClipboardList />, className: styles.notifIconRequirementAssigned },
    org_apply_request: { icon: <FaFileUpload />, className: styles.notifIconOrgJoinRequest },
    org_apply_approved: { icon: <FaClipboardCheck />, className: styles.notifIconOrgJoinApproved },
    org_apply_rejected: { icon: <FaBan />, className: styles.notifIconOrgJoinRejected },
    org_deleted: { icon: <FaUserMinus />, className: styles.notifIconOrgMemberKicked },
    account_deleted: { icon: <FaUserTimes />, className: styles.notifIconOrgJoinRejected },
    account_recovered: { icon: <FaUserCheck />, className: styles.notifIconOrgJoinApproved },
    password_reset: { icon: <FaCog />, className: styles.notifIconSystem },
    article_state_changed: { icon: <FaNewspaper />, className: styles.notifIconArticle },
    assignment_submitted: { icon: <FaFileUpload />, className: styles.notifIconArticleReviewRequest },
    assignment_created: { icon: <FaBullhorn />, className: styles.notifIconSystem },
    assignment_deleted: { icon: <FaUserMinus />, className: styles.notifIconOrgMemberKicked },
};

function getTicketDetailPath(type: unknown, id: unknown): string | null {
    if (!id) {
        return null;
    }
    if (type === "requirement") {
        return `/rd/requirements/${id}`;
    }
    if (type === "bug") {
        return `/rd/bugs/${id}`;
    }
    if (type === "task") {
        return `/rd/tasks/${id}`;
    }
    return null;
}

const getTypeOptions = (t: TFunction<"personal">): SelectOption[] => [
    { id: "all", name: t("notifications.typeOptions.all"), color: "#6c757d" },
    { id: "system", name: t("notifications.typeOptions.system"), color: "#3b82f6" },
    { id: "comment", name: t("notifications.typeOptions.comment"), color: "#10b981" },
    { id: "reply", name: t("notifications.typeOptions.reply"), color: "#10b981" },
    { id: "praise", name: t("notifications.typeOptions.praise"), color: "#f97316" },
    { id: "follow", name: t("notifications.typeOptions.follow"), color: "#8b5cf6" },
    { id: "article", name: t("notifications.typeOptions.article"), color: "#f59e0b" },
    { id: "article_state_changed", name: t("notifications.typeOptions.articleStateChanged"), color: "#f59e0b" },
    { id: "article_review_request", name: t("notifications.typeOptions.articleReviewRequest"), color: "#f59e0b" },
    { id: "article_review_approved", name: t("notifications.typeOptions.articleReviewApproved"), color: "#10b981" },
    { id: "article_review_rejected", name: t("notifications.typeOptions.articleReviewRejected"), color: "#ef4444" },
    { id: "comment_approved", name: t("notifications.typeOptions.commentApproved"), color: "#10b981" },
    { id: "comment_rejected", name: t("notifications.typeOptions.commentRejected"), color: "#ef4444" },
    { id: "comment_spam", name: t("notifications.typeOptions.commentSpam"), color: "#ef4444" },
    { id: "comment_admin_deleted", name: t("notifications.typeOptions.commentAdminDeleted"), color: "#dc2626" },
    { id: "org_role_change", name: t("notifications.typeOptions.orgRoleChange"), color: "#8b5cf6" },
    { id: "org_join_request", name: t("notifications.typeOptions.orgJoinRequest"), color: "#f59e0b" },
    { id: "org_join_approved", name: t("notifications.typeOptions.orgJoinApproved"), color: "#10b981" },
    { id: "org_join_rejected", name: t("notifications.typeOptions.orgJoinRejected"), color: "#ef4444" },
    { id: "org_member_kicked", name: t("notifications.typeOptions.orgMemberKicked"), color: "#dc2626" },
    { id: "org_apply_request", name: t("notifications.typeOptions.orgApplyRequest"), color: "#f59e0b" },
    { id: "org_apply_approved", name: t("notifications.typeOptions.orgApplyApproved"), color: "#10b981" },
    { id: "org_apply_rejected", name: t("notifications.typeOptions.orgApplyRejected"), color: "#ef4444" },
    { id: "org_deleted", name: t("notifications.typeOptions.orgDeleted"), color: "#dc2626" },
    { id: "requirement_assigned", name: t("notifications.typeOptions.requirementAssigned"), color: "#6366f1" },
    { id: "bug_assigned", name: t("notifications.typeOptions.bugAssigned"), color: "#ef4444" },
    { id: "task_assigned", name: t("notifications.typeOptions.taskAssigned"), color: "#10b981" },
    { id: "ticket_comment", name: t("notifications.typeOptions.ticketComment"), color: "#10b981" },
    { id: "ticket_mention", name: t("notifications.typeOptions.ticketMention"), color: "#8b5cf6" },
    { id: "ticket_status_changed", name: t("notifications.typeOptions.ticketStatusChanged"), color: "#f59e0b" },
    { id: "assignment_created", name: t("notifications.typeOptions.assignmentCreated"), color: "#3b82f6" },
    { id: "assignment_submitted", name: t("notifications.typeOptions.assignmentSubmitted"), color: "#10b981" },
    { id: "assignment_deleted", name: t("notifications.typeOptions.assignmentDeleted"), color: "#ef4444" },
    { id: "account_deleted", name: t("notifications.typeOptions.accountDeleted"), color: "#ef4444" },
    { id: "account_recovered", name: t("notifications.typeOptions.accountRecovered"), color: "#10b981" },
    { id: "password_reset", name: t("notifications.typeOptions.passwordReset"), color: "#8b5cf6" },
];

function formatTime(t: TFunction<"personal">, timestamp: number): string {
    const now = Date.now();
    const diff = now - timestamp * 1000;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) {
        return t("notifications.time.justNow");
    }
    if (minutes < 60) {
        return t("notifications.time.minutesAgo", { minutes });
    }
    if (hours < 24) {
        return t("notifications.time.hoursAgo", { hours });
    }
    if (days < 30) {
        return t("notifications.time.daysAgo", { days });
    }
    return new Date(timestamp * 1000).toLocaleDateString("zh-CN");
}

function getPageNumbers(current: number, total: number): (number | string)[] {
    const pages: (number | string)[] = [];
    const maxVisible = 5;

    if (total <= maxVisible) {
        for (let i = 1; i <= total; i++) pages.push(i);
    } else {
        const start = Math.max(1, current - 2);
        const end = Math.min(total, start + maxVisible - 1);
        if (start > 1) {
            pages.push(1);
            if (start > 2) {
                pages.push("...");
            }
        }
        for (let i = start; i <= end; i++) pages.push(i);
        if (end < total) {
            if (end < total - 1) {
                pages.push("...");
            }
            pages.push(total);
        }
    }
    return pages;
}

const PAGE_SIZE = 20;

const NotificationsTab: React.FC = () => {
    const navigate = useNavigate();
    const { t } = useTranslation("personal");
    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const [typeFilter, setTypeFilter] = useState<string>("all");
    const [selectedType, setSelectedType] = useState<SelectOption | null>(() => getTypeOptions(t)[0]);
    const [, setTick] = useState(0);
    const [refreshKey, setRefreshKey] = useState(0);

    // 通知设置
    const [showSettings, setShowSettings] = useState(false);
    const [settings, setSettings] = useState(getSettings);

    // Subscribe to settings changes from other components (e.g., bell dropdown)
    useEffect(() => {
        return subscribeSettings(() => {
            setSettings(getSettings());
        });
    }, []);

    // Subscribe to shared state changes from the bell component
    useEffect(() => {
        return subscribe(() => {
            setNotifications((prev) => prev.map((n) => ({ ...n, is_read: n.is_read || isRead(n.id) })));
            setTick((t) => t + 1);
        });
    }, []);

    // Listen for real-time notifications via WebSocket — reset to page 1
    useEffect(() => {
        const unsub = sessionWS.onMessage("notification", () => {
            setCurrentPage(1);
            setRefreshKey((k) => k + 1);
        });
        return unsub;
    }, []);

    const fetchNotifications = useCallback(async () => {
        setLoading(true);
        try {
            const enabledTypes = getEnabledTypes();
            const allTypesCount = Object.keys(getSettings()).length;
            const data = await NotificationService.getNotifications({
                page: currentPage,
                size: PAGE_SIZE,
                type: typeFilter !== "all" ? typeFilter : undefined,
            });
            // 未全部启用时，客户端再过滤一层
            const filtered =
                enabledTypes.length === allTypesCount
                    ? data.list
                    : data.list.filter((n: NotificationItem) => enabledTypes.includes(n.type as NotifType));
            setNotifications(filtered);
            setTotal(data.total ?? data.list.length);
        } catch {
            // 静默处理
        } finally {
            setLoading(false);
        }
    }, [currentPage, typeFilter, settings]);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications, refreshKey]);

    const handleTypeChange = (option: SelectOption | null) => {
        setSelectedType(option);
        setTypeFilter(String(option?.id ?? "all"));
        setCurrentPage(1);
    };

    const handleSettingToggle = (type: NotifType, checked: boolean) => {
        setTypeEnabled(type, checked);
        setSettings(getSettings());
        setCurrentPage(1);
    };

    const handleMarkAllRead = () => {
        NotificationService.markAllAsRead().catch(() => {});
        markAllRead(notifications.map((n) => n.id));
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        setUnreadCount(0);
    };

    const handleItemClick = (item: NotificationItem) => {
        if (!item.is_read) {
            markRead(item.id);
            NotificationService.markAsRead(item.id).catch(() => {});
            setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)));
        }

        // RD 平台通知 → 跳转到对应工单详情
        if (item.type === "bug_assigned" && item.bug_id) {
            navigate(`/rd/bugs/${item.bug_id}`);
            return;
        }
        if (item.type === "requirement_assigned" && item.requirement_id) {
            navigate(`/rd/requirements/${item.requirement_id}`);
            return;
        }
        if (item.type === "task_assigned" && item.task_id) {
            navigate(`/rd/tasks/${item.task_id}`);
            return;
        }
        if (item.type === "ticket_comment" || item.type === "ticket_mention" || item.type === "ticket_status_changed") {
            const ticketPath =
                item.link && item.link.startsWith("/") ? item.link : getTicketDetailPath(item.ticket_type, item.ticket_id);
            if (ticketPath) {
                navigate(ticketPath);
                return;
            }
        }

        // 组织创建申请通过 → 跳转到组织详情
        if (item.type === "org_apply_approved" && item.org_id) {
            navigate(`/organization/detail/${item.org_id}`);
            return;
        }

        // 作业相关通知
        if (item.type === "assignment_submitted" && item.assignment_id) {
            navigate(`/assignment/submissions/${item.assignment_id}`);
            return;
        }
        if (item.type === "assignment_created" && item.assignment_id) {
            navigate(`/assignment/submit/${item.assignment_id}`);
            return;
        }

        // 文章相关通知 → 跳转到文章详情
        if (item.article_id) {
            navigate(`/article/${item.article_id}`);
            return;
        }

        // link 作为兜底
        if (item.link) {
            navigate(item.link);
        }
    };

    const typeMeta = (type: string) => TYPE_ICON_MAP[type] || TYPE_ICON_MAP.system;

    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const endIndex = Math.min(startIndex + notifications.length, total);
    const unreadCount = notifications.filter((n: NotificationItem) => !n.is_read && !isRead(n.id)).length;

    // 设置面板中要用到的类型列表
    const settingTypes: { key: NotifType; label: string }[] = [
        { key: "system", label: t("notifications.settingTypes.system") },
        { key: "comment", label: t("notifications.settingTypes.comment") },
        { key: "reply", label: t("notifications.settingTypes.reply") },
        { key: "praise", label: t("notifications.settingTypes.praise") },
        { key: "follow", label: t("notifications.settingTypes.follow") },
        { key: "article", label: t("notifications.settingTypes.article") },
        { key: "article_state_changed", label: t("notifications.settingTypes.articleStateChanged") },
        { key: "article_review_request", label: t("notifications.settingTypes.articleReviewRequest") },
        { key: "article_review_approved", label: t("notifications.settingTypes.articleReviewApproved") },
        { key: "article_review_rejected", label: t("notifications.settingTypes.articleReviewRejected") },
        { key: "comment_approved", label: t("notifications.settingTypes.commentApproved") },
        { key: "comment_rejected", label: t("notifications.settingTypes.commentRejected") },
        { key: "comment_spam", label: t("notifications.settingTypes.commentSpam") },
        { key: "comment_admin_deleted", label: t("notifications.settingTypes.commentAdminDeleted") },
        { key: "org_role_change", label: t("notifications.settingTypes.orgRoleChange") },
        { key: "org_join_request", label: t("notifications.settingTypes.orgJoinRequest") },
        { key: "org_join_approved", label: t("notifications.settingTypes.orgJoinApproved") },
        { key: "org_join_rejected", label: t("notifications.settingTypes.orgJoinRejected") },
        { key: "org_member_kicked", label: t("notifications.settingTypes.orgMemberKicked") },
        { key: "org_apply_request", label: t("notifications.settingTypes.orgApplyRequest") },
        { key: "org_apply_approved", label: t("notifications.settingTypes.orgApplyApproved") },
        { key: "org_apply_rejected", label: t("notifications.settingTypes.orgApplyRejected") },
        { key: "org_deleted", label: t("notifications.settingTypes.orgDeleted") },
        { key: "requirement_assigned", label: t("notifications.settingTypes.requirementAssigned") },
        { key: "bug_assigned", label: t("notifications.settingTypes.bugAssigned") },
        { key: "task_assigned", label: t("notifications.settingTypes.taskAssigned") },
        { key: "ticket_comment", label: t("notifications.settingTypes.ticketComment") },
        { key: "ticket_mention", label: t("notifications.settingTypes.ticketMention") },
        { key: "ticket_status_changed", label: t("notifications.settingTypes.ticketStatusChanged") },
        { key: "assignment_created", label: t("notifications.settingTypes.assignmentCreated") },
        { key: "assignment_submitted", label: t("notifications.settingTypes.assignmentSubmitted") },
        { key: "assignment_deleted", label: t("notifications.settingTypes.assignmentDeleted") },
        { key: "account_deleted", label: t("notifications.settingTypes.accountDeleted") },
        { key: "account_recovered", label: t("notifications.settingTypes.accountRecovered") },
        { key: "password_reset", label: t("notifications.settingTypes.passwordReset") },
    ];

    return (
        <div className={styles.contentSection}>
            {/* Header */}
            <div className={styles.sectionHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <h2>{t("notifications.title")}</h2>
                    {unreadCount > 0 && (
                        <span className={styles.unreadBadge}>{t("notifications.unreadBadge", { value: unreadCount })}</span>
                    )}
                </div>
                {unreadCount > 0 && (
                    <button className={styles.markAllReadBtn} onClick={handleMarkAllRead}>
                        <FaCheckDouble />
                        {t("notifications.markAllRead")}
                    </button>
                )}
            </div>

            {/* Filter bar */}
            <div className={styles.searchFilterBar}>
                <div className={styles.notifTypeFilter}>
                    <CustomSelect
                        name={t("notifications.filterName")}
                        options={getTypeOptions(t)}
                        value={selectedType}
                        onChange={handleTypeChange}
                        hideBadge={true}
                    />
                </div>
                <button className={styles.notifSettingsBtn} onClick={() => setShowSettings(true)}>
                    <FaCog />
                    {t("notifications.settingsButton")}
                </button>
            </div>

            {/* Notification list */}
            <div className={styles.notifList}>
                {loading ? (
                    <div className={styles.notifEmpty}>
                        <span>{t("notifications.loading")}</span>
                    </div>
                ) : notifications.length === 0 ? (
                    <div className={styles.notifEmpty}>
                        <FaBellSlash className={styles.notifEmptyIcon} />
                        <span>{t("notifications.empty")}</span>
                    </div>
                ) : (
                    notifications.map((item) => {
                        const meta = typeMeta(item.type);
                        return (
                            <div
                                key={item.id}
                                className={`${styles.notifItem} ${!item.is_read ? styles.notifItemUnread : ""}`}
                                onClick={() => handleItemClick(item)}
                            >
                                <div className={`${styles.notifItemIcon} ${meta.className}`}>{meta.icon}</div>
                                <div className={styles.notifItemBody}>
                                    <div className={styles.notifItemTitle}>
                                        {resolveBackendMessage(item.title_id, item.params, item.title)}
                                        {!item.is_read && <span className={styles.notifItemDot} />}
                                    </div>
                                    <div className={styles.notifItemContent}>
                                        {resolveBackendMessage(item.content_id, item.params, item.content)}
                                    </div>
                                    <div className={styles.notifItemTime}>{formatTime(t, item.create_time)}</div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Pagination */}
            <div className={styles.pagination}>
                <div className={styles.paginationInfo}>
                    {t("notifications.pagination.info", { start: total > 0 ? startIndex + 1 : 0, end: endIndex, total })}
                </div>
                <div className={styles.paginationControls}>
                    <button className={styles.paginationButton} onClick={() => setCurrentPage(1)} disabled={currentPage === 1}>
                        {t("notifications.pagination.first")}
                    </button>
                    <button
                        className={styles.paginationButton}
                        onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                        disabled={currentPage === 1}
                    >
                        {t("notifications.pagination.prev")}
                    </button>
                    {getPageNumbers(currentPage, totalPages).map((page, index) => (
                        <button
                            key={index}
                            className={`${styles.paginationButton} ${currentPage === page ? styles.active : ""}`}
                            onClick={() => page !== "..." && setCurrentPage(page as number)}
                            disabled={page === "..." || total === 0}
                        >
                            {page}
                        </button>
                    ))}
                    <button
                        className={styles.paginationButton}
                        onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                        disabled={currentPage === totalPages}
                    >
                        {t("notifications.pagination.next")}
                    </button>
                    <button
                        className={styles.paginationButton}
                        onClick={() => setCurrentPage(totalPages)}
                        disabled={currentPage === totalPages}
                    >
                        {t("notifications.pagination.last")}
                    </button>
                </div>
            </div>

            {/* Settings Modal */}
            <Modal
                visible={showSettings}
                title={t("notifications.settingsTitle")}
                onClose={() => setShowSettings(false)}
                size="small"
                footer={
                    <button className={styles.cancelButton} onClick={() => setShowSettings(false)}>
                        {t("notifications.close")}
                    </button>
                }
            >
                <div className={styles.settingsList}>
                    {settingTypes.map(({ key, label }) => {
                        const meta = typeMeta(key);
                        return (
                            <div key={key} className={styles.settingsItem}>
                                <div className={styles.settingsItemLeft}>
                                    <span className={`${styles.settingsItemIcon} ${meta.className}`}>{meta.icon}</span>
                                    <span className={styles.settingsItemLabel}>{label}</span>
                                </div>
                                <Switch
                                    checked={settings[key]}
                                    size="small"
                                    onChange={(checked) => handleSettingToggle(key, checked)}
                                />
                            </div>
                        );
                    })}
                </div>
            </Modal>
        </div>
    );
};

export default NotificationsTab;
