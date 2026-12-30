import { parseRouteId } from "@/utils/RouteId.ts";
import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useLocation } from "react-router-dom";
import { useRdNavigate } from "@/hooks/UseRdNavigate.ts";
import { formatDateTime } from "@/utils/Utils.ts";
import {
    FaArrowLeft,
    FaEdit,
    FaSave,
    FaTimes,
    FaClipboardList,
    FaBug,
    FaTasks,
    FaBell,
    FaComment,
    FaTrash,
    FaPaperPlane,
    FaClock,
    FaCheck,
} from "react-icons/fa";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./TicketDetail.module.css";
import Loading from "@/components/loading/Loading";
import Input from "@/components/input/Input";
import DatePicker from "@/components/datePicker/DatePicker";
import CustomSelect from "@/components/customSelect/CustomSelect";
import message from "@/components/message/Message";
import { confirm } from "@/components/confirm/Confirm";
import Avatar from "@/components/avatar/Avatar";
import MarkdownContent from "@/components/markdownContent/MarkdownContent";
import { useRdOrg } from "@/contexts/RdOrgContext";
import { useAuth } from "@/contexts/AuthContext";
import { RdPlatformService as RdAPI } from "@/services/RdPlatformService.ts";
import AssigneeDisplay from "@/components/assigneeDisplay/AssigneeDisplay";
import type { SelectOption } from "../../types";
import type { Requirement, Bug, Task, TicketComment, TicketActivity, TicketMember } from "@/types/RdPlatform.ts";

type EntityType = "requirement" | "bug" | "task";

function getTypeFromPath(pathname: string): EntityType {
    if (pathname.includes("/requirements/")) {
        return "requirement";
    }
    if (pathname.includes("/bugs/")) {
        return "bug";
    }
    return "task";
}

function getTypeIcon(type: EntityType) {
    if (type === "requirement") {
        return <FaClipboardList />;
    }
    if (type === "bug") {
        return <FaBug />;
    }
    return <FaTasks />;
}

function getListPath(type: EntityType): string {
    if (type === "requirement") {
        return "/rd/requirements";
    }
    if (type === "bug") {
        return "/rd/bugs";
    }
    return "/rd/tasks";
}

type DetailItem = Requirement | Bug | Task;

const COMMENT_MAX_LENGTH = 5000;

function countCharacters(value: string): number {
    return Array.from(value).length;
}

function mergeTicketComments(previous: TicketComment[], incoming: TicketComment[]): TicketComment[] {
    const merged = new Map<string, TicketComment>();
    previous.forEach((comment) => merged.set(comment.id, comment));
    incoming.forEach((comment) => merged.set(comment.id, comment));
    return Array.from(merged.values()).sort((a, b) => {
        const timeDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (timeDiff !== 0) {
            return timeDiff;
        }
        return Number(a.id) - Number(b.id);
    });
}

const TicketDetail: React.FC = () => {
    const { id: encodedId } = useParams<{ id: string }>();
    const navigate = useRdNavigate();
    const location = useLocation();
    const { orgNameMap } = useRdOrg();
    const { user } = useAuth();
    const { t } = useTranslation("rd");

    const entityType = getTypeFromPath(location.pathname);
    const id = String(parseRouteId(encodedId) ?? "");

    const [item, setItem] = useState<DetailItem | null>(null);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState<Record<string, string>>({});
    const [memberOptions, setMemberOptions] = useState<SelectOption[]>([]);

    // ---- Collaboration state ----
    const [collabTab, setCollabTab] = useState<"comments" | "activities">("comments");
    const [comments, setComments] = useState<TicketComment[]>([]);
    const [commentTotal, setCommentTotal] = useState(0);
    const [commentPage, setCommentPage] = useState(1);
    const [commentPageSize, setCommentPageSize] = useState(20);
    const [commentsHasMore, setCommentsHasMore] = useState(false);
    const [commentsLoading, setCommentsLoading] = useState(true);
    const [commentsLoadingMore, setCommentsLoadingMore] = useState(false);
    const [activities, setActivities] = useState<TicketActivity[]>([]);
    const [activityPage, setActivityPage] = useState(1);
    const [activityPageSize, setActivityPageSize] = useState(30);
    const [activitiesHasMore, setActivitiesHasMore] = useState(false);
    const [activitiesLoading, setActivitiesLoading] = useState(true);
    const [activitiesLoadingMore, setActivitiesLoadingMore] = useState(false);
    const [collabLoadFailed, setCollabLoadFailed] = useState(false);
    const [mentionMembers, setMentionMembers] = useState<TicketMember[]>([]);
    const [newComment, setNewComment] = useState("");
    const [replyTarget, setReplyTarget] = useState<TicketComment | null>(null);
    const [selectedMentions, setSelectedMentions] = useState<TicketMember[]>([]);
    const [mentionOpen, setMentionOpen] = useState(false);
    const [commentSubmitting, setCommentSubmitting] = useState(false);
    const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
    const [editContent, setEditContent] = useState("");
    const [editMentions, setEditMentions] = useState<TicketMember[]>([]);
    const [editMentionOpen, setEditMentionOpen] = useState(false);
    const [commentSavingId, setCommentSavingId] = useState<string | null>(null);
    const [commentDeletingId, setCommentDeletingId] = useState<string | null>(null);
    const [watchBusy, setWatchBusy] = useState(false);
    const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
    const commentInputRef = useRef<HTMLTextAreaElement>(null);
    const focusedCommentRef = useRef<string | null>(null);
    const focusLoadFailedRef = useRef(false);

    const focusCommentId = new URLSearchParams(location.search).get("comment") || "";
    const currentUserId = String(user?.id ?? "");
    const mentionableMembers = mentionMembers.filter((member) => member.id !== currentUserId);

    // ---- Option lists ----

    const reqStatusOptions: SelectOption[] = [
        { id: "new", name: t("ticketDetail.option.status.new"), color: "#3b82f6" },
        { id: "developing", name: t("ticketDetail.option.status.developing"), color: "#eab308" },
        { id: "testing", name: t("ticketDetail.option.status.testing"), color: "#a855f7" },
        { id: "done", name: t("ticketDetail.option.status.done"), color: "#22c55e" },
        { id: "closed", name: t("ticketDetail.option.status.closed"), color: "#6b7280" },
    ];

    const bugStatusOptions: SelectOption[] = [
        { id: "new", name: t("ticketDetail.option.status.new"), color: "#3b82f6" },
        { id: "processing", name: t("ticketDetail.option.status.processing"), color: "#a855f7" },
        { id: "verified", name: t("ticketDetail.option.status.verified"), color: "#22c55e" },
        { id: "closed", name: t("ticketDetail.option.status.closed"), color: "#6b7280" },
        { id: "reopened", name: t("ticketDetail.option.status.reopened"), color: "#ef4444" },
    ];

    const taskStatusOptions: SelectOption[] = [
        { id: "todo", name: t("ticketDetail.option.status.todo"), color: "#6b7280" },
        { id: "doing", name: t("ticketDetail.option.status.doing"), color: "#3b82f6" },
        { id: "done", name: t("ticketDetail.option.status.done"), color: "#22c55e" },
        { id: "closed", name: t("ticketDetail.option.status.closed"), color: "#6b7280" },
    ];

    const priorityOptions: SelectOption[] = [
        { id: "high", name: t("ticketDetail.option.priority.high"), color: "#ef4444" },
        { id: "medium", name: t("ticketDetail.option.priority.medium"), color: "#f59e0b" },
        { id: "low", name: t("ticketDetail.option.priority.low"), color: "#22c55e" },
    ];

    const bugPriorityOptions: SelectOption[] = [
        { id: "urgent", name: t("ticketDetail.option.priority.urgent"), color: "#dc2626" },
        ...priorityOptions,
    ];

    const severityOptions: SelectOption[] = [
        { id: "fatal", name: t("ticketDetail.option.severity.fatal"), color: "#dc2626" },
        { id: "serious", name: t("ticketDetail.option.severity.serious"), color: "#ea580c" },
        { id: "normal", name: t("ticketDetail.option.severity.normal"), color: "#f59e0b" },
        { id: "minor", name: t("ticketDetail.option.severity.minor"), color: "#22c55e" },
    ];

    const getTypeLabel = (type: EntityType): string => {
        if (type === "requirement") {
            return t("ticketDetail.type.requirement");
        }
        if (type === "bug") {
            return t("ticketDetail.type.bug");
        }
        return t("ticketDetail.type.task");
    };

    const reqStatusText: Record<string, string> = {
        new: t("ticketDetail.option.status.new"),
        developing: t("ticketDetail.option.status.developing"),
        testing: t("ticketDetail.option.status.testing"),
        done: t("ticketDetail.option.status.done"),
        closed: t("ticketDetail.option.status.closed"),
    };
    const bugStatusText: Record<string, string> = {
        new: t("ticketDetail.option.status.new"),
        processing: t("ticketDetail.option.status.processing"),
        verified: t("ticketDetail.option.status.verified"),
        closed: t("ticketDetail.option.status.closed"),
        reopened: t("ticketDetail.option.status.reopened"),
    };
    const taskStatusText: Record<string, string> = {
        todo: t("ticketDetail.option.status.todo"),
        doing: t("ticketDetail.option.status.doing"),
        done: t("ticketDetail.option.status.done"),
        closed: t("ticketDetail.option.status.closed"),
    };
    const priorityText: Record<string, string> = {
        urgent: t("ticketDetail.option.priority.urgent"),
        high: t("ticketDetail.option.priority.high"),
        medium: t("ticketDetail.option.priority.medium"),
        low: t("ticketDetail.option.priority.low"),
    };
    const severityText: Record<string, string> = {
        fatal: t("ticketDetail.option.severity.fatal"),
        serious: t("ticketDetail.option.severity.serious"),
        normal: t("ticketDetail.option.severity.normal"),
        minor: t("ticketDetail.option.severity.minor"),
    };

    // fetch org members when entering edit mode
    useEffect(() => {
        if (editing && item) {
            const orgId = (item as any).organizationId;
            if (orgId) {
                RdAPI.getOrgMembers(orgId)
                    .then((members) => {
                        setMemberOptions(
                            members.map((m) => ({ id: m.userId, name: m.name, color: "#6c757d", avatar: m.avatar || "" })),
                        );
                    })
                    .catch(() => setMemberOptions([]));
            }
        }
    }, [editing, item]);

    useEffect(() => {
        if (!id) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const fetcher =
            entityType === "requirement"
                ? RdAPI.getRequirementById(id)
                : entityType === "bug"
                  ? RdAPI.getBugById(id)
                  : RdAPI.getTaskById(id);
        fetcher
            .then((data) => {
                setItem(data as DetailItem);
                if (data) {
                    initForm(data);
                }
            })
            .catch(() => setItem(null))
            .finally(() => setLoading(false));
    }, [id, entityType]);

    useEffect(() => {
        if (!id) {
            return;
        }
        let cancelled = false;
        let failureNotified = false;
        const initialCommentSize = focusCommentId ? 100 : 20;

        setComments([]);
        setCommentTotal(0);
        setCommentPage(1);
        setCommentPageSize(initialCommentSize);
        setCommentsHasMore(false);
        setCommentsLoading(true);
        setCommentsLoadingMore(false);
        setActivities([]);
        setActivityPage(1);
        setActivityPageSize(30);
        setActivitiesHasMore(false);
        setActivitiesLoading(true);
        setActivitiesLoadingMore(false);
        setCollabLoadFailed(false);
        setCollabTab("comments");
        setNewComment("");
        setReplyTarget(null);
        setSelectedMentions([]);
        setMentionOpen(false);
        setEditingCommentId(null);
        setEditContent("");
        setEditMentions([]);
        setEditMentionOpen(false);
        setHighlightedCommentId(null);
        focusedCommentRef.current = null;
        focusLoadFailedRef.current = false;

        const notifyLoadFailure = () => {
            if (cancelled) {
                return;
            }
            setCollabLoadFailed(true);
            if (!failureNotified) {
                failureNotified = true;
                message.error(t("ticketDetail.collaboration.loadFailed"));
            }
        };

        void RdAPI.getTicketComments(entityType, id, 1, initialCommentSize)
            .then((res) => {
                if (cancelled) {
                    return;
                }
                setComments(res.data);
                setCommentTotal(res.total);
                setCommentPage(res.page ?? 1);
                setCommentPageSize(res.size ?? initialCommentSize);
                setCommentsHasMore(Boolean(res.hasMore));
            })
            .catch(notifyLoadFailure)
            .finally(() => {
                if (!cancelled) {
                    setCommentsLoading(false);
                }
            });

        void RdAPI.getTicketActivities(entityType, id, 1, 30)
            .then((res) => {
                if (cancelled) {
                    return;
                }
                setActivities(res.data);
                setActivityPage(res.page ?? 1);
                setActivityPageSize(res.size ?? 30);
                setActivitiesHasMore(Boolean(res.hasMore));
            })
            .catch(notifyLoadFailure)
            .finally(() => {
                if (!cancelled) {
                    setActivitiesLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [id, entityType, focusCommentId, t]);

    useEffect(() => {
        const organizationId = item?.organizationId;
        if (!organizationId) {
            setMentionMembers([]);
            return;
        }
        let cancelled = false;
        RdAPI.getOrgMembers(organizationId)
            .then((members) => {
                if (cancelled) {
                    return;
                }
                setMentionMembers(
                    members.map((member) => ({
                        id: String(member.userId),
                        name: member.name,
                        avatar: member.avatar || "",
                    })),
                );
            })
            .catch(() => {
                if (!cancelled) {
                    setMentionMembers([]);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [item?.organizationId]);

    const initForm = (data: DetailItem) => {
        const f: Record<string, string> = {};
        f.title = (data as any).title || "";
        f.status = (data as any).status || "";
        f.priority = (data as any).priority || "";
        f.assignee = (data as any).assignee || "";
        f.description = (data as any).description || "";

        if (entityType === "requirement") {
            const r = data as Requirement;
            f.iteration = r.iteration || "";
            f.category = r.category || "";
            f.source = r.source || "";
        } else if (entityType === "bug") {
            const b = data as Bug;
            f.severity = b.severity || "normal";
            f.module = b.module || "";
            f.environment = b.environment || "";
            f.stepsToReproduce = b.stepsToReproduce || "";
        } else {
            const t = data as Task;
            f.deadline = t.deadline || "";
            f.estimatedHours = String(t.estimatedHours || 0);
        }
        setForm(f);
    };

    const refreshItem = async () => {
        if (!id) {
            return;
        }
        try {
            const data = await (entityType === "requirement"
                ? RdAPI.getRequirementById(id)
                : entityType === "bug"
                  ? RdAPI.getBugById(id)
                  : RdAPI.getTaskById(id));
            if (data) {
                setItem(data as DetailItem);
            }
        } catch {
            // 辅助刷新失败不打断当前交互，用户下次进入页面时会重新加载完整详情。
        }
    };

    /** 保存后重新拉取最近的活动，避免时间线停留在旧状态。 */
    const refreshActivities = async () => {
        if (!id) {
            return;
        }
        // 保留已经展开的条数；刷新后仍从最新一条开始展示。
        const refreshSize = Math.min(100, Math.max(30, activityPage * activityPageSize));
        try {
            const result = await RdAPI.getTicketActivities(entityType, id, 1, refreshSize);
            setActivities(result.data);
            setActivityPage(result.page ?? 1);
            setActivityPageSize(result.size ?? refreshSize);
            setActivitiesHasMore(Boolean(result.hasMore));
        } catch {
            // 主数据已保存成功，活动时间线刷新失败时保留旧数据，不影响当前操作。
        }
    };

    const handleWatchToggle = async () => {
        if (!item || !id || watchBusy) {
            return;
        }
        setWatchBusy(true);
        try {
            const result = await RdAPI.setTicketWatch(entityType, id, !item.isWatching);
            setItem((previous) => {
                if (!previous) {
                    return previous;
                }
                return {
                    ...previous,
                    isWatching: result.isWatching,
                    watcherCount: result.watcherCount,
                } as DetailItem;
            });
            message.success(
                t(result.isWatching ? "ticketDetail.collaboration.watchSuccess" : "ticketDetail.collaboration.unwatchSuccess"),
            );
        } catch (err: any) {
            message.error(err?.message || t("ticketDetail.collaboration.watchFailed"));
        } finally {
            setWatchBusy(false);
        }
    };

    const loadMoreComments = async () => {
        if (!id || commentsLoadingMore || !commentsHasMore) {
            return;
        }
        setCommentsLoadingMore(true);
        try {
            const result = await RdAPI.getTicketComments(entityType, id, commentPage + 1, commentPageSize);
            setComments((previous) => mergeTicketComments(previous, result.data));
            setCommentTotal(result.total);
            setCommentPage(result.page ?? commentPage + 1);
            setCommentPageSize(result.size ?? commentPageSize);
            setCommentsHasMore(Boolean(result.hasMore));
            focusLoadFailedRef.current = false;
        } catch {
            focusLoadFailedRef.current = true;
            message.error(t("ticketDetail.collaboration.loadFailed"));
        } finally {
            setCommentsLoadingMore(false);
        }
    };

    const loadMoreActivities = async () => {
        if (!id || activitiesLoadingMore || !activitiesHasMore) {
            return;
        }
        setActivitiesLoadingMore(true);
        try {
            const result = await RdAPI.getTicketActivities(entityType, id, activityPage + 1, activityPageSize);
            setActivities((previous) => {
                const merged = new Map(previous.map((activity) => [activity.id, activity]));
                result.data.forEach((activity) => merged.set(activity.id, activity));
                return Array.from(merged.values());
            });
            setActivityPage(result.page ?? activityPage + 1);
            setActivityPageSize(result.size ?? activityPageSize);
            setActivitiesHasMore(Boolean(result.hasMore));
        } catch {
            message.error(t("ticketDetail.collaboration.loadFailed"));
        } finally {
            setActivitiesLoadingMore(false);
        }
    };

    const toggleSelectedMention = (member: TicketMember) => {
        setSelectedMentions((previous) =>
            previous.some((item) => item.id === member.id) ? previous.filter((item) => item.id !== member.id) : [...previous, member],
        );
    };

    const toggleEditMention = (member: TicketMember) => {
        setEditMentions((previous) =>
            previous.some((item) => item.id === member.id) ? previous.filter((item) => item.id !== member.id) : [...previous, member],
        );
    };

    const startReply = (comment: TicketComment) => {
        setReplyTarget(comment);
        setEditingCommentId(null);
        setEditMentionOpen(false);
        window.setTimeout(() => commentInputRef.current?.focus(), 0);
    };

    const startEditComment = (comment: TicketComment) => {
        setEditingCommentId(comment.id);
        setEditContent(comment.content);
        setEditMentions(
            comment.mentions.map((mention) => ({
                id: mention.userId,
                name: mention.name,
            })),
        );
        setEditMentionOpen(false);
        setMentionOpen(false);
    };

    const cancelEditComment = () => {
        setEditingCommentId(null);
        setEditContent("");
        setEditMentions([]);
        setEditMentionOpen(false);
    };

    const handleCreateComment = async () => {
        if (!id || commentSubmitting) {
            return;
        }
        const content = newComment.trim();
        if (!content) {
            message.warn(t("ticketDetail.collaboration.contentRequired"));
            return;
        }
        if (countCharacters(content) > COMMENT_MAX_LENGTH) {
            message.warn(t("ticketDetail.collaboration.contentTooLong", { max: COMMENT_MAX_LENGTH }));
            return;
        }
        setCommentSubmitting(true);
        try {
            const created = await RdAPI.createTicketComment(entityType, id, {
                content,
                replyToId: replyTarget?.id,
                mentionedUserIds: selectedMentions.map((member) => member.id),
            });
            setComments((previous) => mergeTicketComments(previous, [created]));
            setCommentTotal((previous) => previous + 1);
            setNewComment("");
            setReplyTarget(null);
            setSelectedMentions([]);
            setMentionOpen(false);
            setCollabTab("comments");
            message.success(t("ticketDetail.collaboration.commentCreated"));
            void refreshItem();
        } catch (err: any) {
            message.error(err?.message || t("ticketDetail.collaboration.operationFailed"));
        } finally {
            setCommentSubmitting(false);
        }
    };

    const handleUpdateComment = async (comment: TicketComment) => {
        if (!id || commentSavingId) {
            return;
        }
        const content = editContent.trim();
        if (!content) {
            message.warn(t("ticketDetail.collaboration.contentRequired"));
            return;
        }
        if (countCharacters(content) > COMMENT_MAX_LENGTH) {
            message.warn(t("ticketDetail.collaboration.contentTooLong", { max: COMMENT_MAX_LENGTH }));
            return;
        }
        setCommentSavingId(comment.id);
        try {
            const updated = await RdAPI.updateTicketComment(entityType, id, comment.id, {
                content,
                mentionedUserIds: editMentions.map((member) => member.id),
            });
            if (updated) {
                setComments((previous) => previous.map((item) => (item.id === comment.id ? updated : item)));
                message.success(t("ticketDetail.collaboration.commentUpdated"));
                cancelEditComment();
            } else {
                message.error(t("ticketDetail.collaboration.operationFailed"));
            }
        } catch (err: any) {
            message.error(err?.message || t("ticketDetail.collaboration.operationFailed"));
        } finally {
            setCommentSavingId(null);
        }
    };

    const handleDeleteComment = async (comment: TicketComment) => {
        if (!id || commentDeletingId) {
            return;
        }
        const confirmed = await confirm({
            title: t("ticketDetail.collaboration.deleteTitle"),
            content: t("ticketDetail.collaboration.deleteContent"),
            confirmText: t("ticketDetail.collaboration.delete"),
            cancelText: t("ticketDetail.collaboration.cancel"),
        });
        if (!confirmed) {
            return;
        }
        setCommentDeletingId(comment.id);
        try {
            await RdAPI.deleteTicketComment(entityType, id, comment.id);
            setComments((previous) =>
                previous
                    .filter((item) => item.id !== comment.id)
                    .map((item) => (item.replyTo?.id === comment.id ? { ...item, replyTo: null } : item)),
            );
            setCommentTotal((previous) => Math.max(0, previous - 1));
            if (replyTarget?.id === comment.id) {
                setReplyTarget(null);
            }
            if (editingCommentId === comment.id) {
                cancelEditComment();
            }
            message.success(t("ticketDetail.collaboration.commentDeleted"));
            void refreshItem();
        } catch (err: any) {
            message.error(err?.message || t("ticketDetail.collaboration.operationFailed"));
        } finally {
            setCommentDeletingId(null);
        }
    };

    const handleSave = async () => {
        if (!item || !id) {
            return;
        }
        setSaving(true);
        try {
            if (entityType === "requirement") {
                await RdAPI.updateRequirement(id, {
                    title: form.title,
                    status: form.status as Requirement["status"],
                    priority: form.priority as Requirement["priority"],
                    assignee: form.assignee,
                    organizationId: (item as Requirement).organizationId,
                    iteration: form.iteration,
                    category: form.category,
                    source: form.source,
                    description: form.description,
                });
            } else if (entityType === "bug") {
                await RdAPI.updateBug(id, {
                    title: form.title,
                    status: form.status as Bug["status"],
                    severity: form.severity as Bug["severity"],
                    priority: form.priority as Bug["priority"],
                    assignee: form.assignee,
                    organizationId: (item as Bug).organizationId,
                    module: form.module,
                    environment: form.environment,
                    stepsToReproduce: form.stepsToReproduce,
                    description: form.description,
                });
            } else {
                await RdAPI.updateTask(id, {
                    title: form.title,
                    status: form.status as Task["status"],
                    priority: form.priority as Task["priority"],
                    assignee: form.assignee,
                    organizationId: (item as Task).organizationId,
                    deadline: form.deadline,
                    estimatedHours: Number(form.estimatedHours) || 0,
                    description: form.description,
                });
            }
            const data = await (entityType === "requirement"
                ? RdAPI.getRequirementById(id)
                : entityType === "bug"
                  ? RdAPI.getBugById(id)
                  : RdAPI.getTaskById(id));
            setItem(data as DetailItem);
            setEditing(false);
            message.success(t("ticketDetail.message.saveSuccess"));
            await refreshActivities();
        } catch (err: any) {
            message.error(err?.message || t("ticketDetail.message.saveFailed"));
        } finally {
            setSaving(false);
        }
    };

    useEffect(() => {
        if (!focusCommentId || commentsLoading || commentsLoadingMore) {
            return;
        }
        if (focusedCommentRef.current === focusCommentId) {
            return;
        }
        if (!comments.some((comment) => comment.id === focusCommentId)) {
            if (commentsHasMore && !focusLoadFailedRef.current) {
                void loadMoreComments();
            }
            return;
        }
        focusedCommentRef.current = focusCommentId;
        setCollabTab("comments");
        setHighlightedCommentId(focusCommentId);
        const timer = window.setTimeout(() => {
            document.getElementById(`ticket-comment-${focusCommentId}`)?.scrollIntoView({
                behavior: "smooth",
                block: "center",
            });
        }, 100);
        return () => window.clearTimeout(timer);
    }, [focusCommentId, comments, commentsLoading, commentsLoadingMore, commentsHasMore]);

    // ---- render helpers ----

    const fieldLabel = (label: string, required?: boolean) => (
        <label className={styles.formLabel}>
            {label} {required && <span className={styles.formLabelRequired}>*</span>}
        </label>
    );

    const metaField = (label: string, value: React.ReactNode) => (
        <div className={styles.metaCard}>
            <div className={styles.metaCardLabel}>{label}</div>
            <div className={styles.metaCardValue}>{value || "-"}</div>
        </div>
    );

    const getActivityText = (activity: TicketActivity): string => {
        const name = activity.actor.name || t("ticketDetail.activity.unknownUser");
        const type = getTypeLabel(entityType);
        const oldValue = activity.fromValue ?? "—";
        const newValue = activity.toValue ?? "—";
        const fieldLabels: Record<string, string> = {
            assignee_changed: t("ticketDetail.form.assignee"),
            priority_changed: t("ticketDetail.form.priority"),
            severity_changed: t("ticketDetail.form.severity"),
            deadline_changed: t("ticketDetail.form.deadline"),
            title_changed: t("ticketDetail.form.title"),
            description_changed: t("ticketDetail.form.description"),
            related_changed: t("ticketDetail.meta.relatedRequirement"),
            category_changed: t("ticketDetail.form.category"),
            iteration_changed: t("ticketDetail.form.iteration"),
        };

        if (activity.action === "created") {
            return t("ticketDetail.activity.created", { name, type });
        }
        if (activity.action === "deleted") {
            return t("ticketDetail.activity.deleted", { name, type });
        }
        if (activity.action === "commented" || activity.action === "comment_added") {
            return t("ticketDetail.activity.commented", { name, type });
        }
        if (activity.action === "status_changed") {
            return t("ticketDetail.activity.statusChanged", { name, old: oldValue, new: newValue });
        }
        if (fieldLabels[activity.action] && activity.fromValue !== undefined && activity.toValue !== undefined) {
            return t("ticketDetail.activity.fieldChanged", {
                name,
                field: fieldLabels[activity.action],
                old: oldValue,
                new: newValue,
            });
        }
        if (activity.action === "updated" || activity.action === "description_changed") {
            return t("ticketDetail.activity.updated", { name, type });
        }
        return t("ticketDetail.activity.unknown", { name, type });
    };

    // ---- loading ----

    if (loading) {
        return (
            <div className={styles.container}>
                <div className={styles.loadingWrap}>
                    <Loading />
                </div>
            </div>
        );
    }

    // ---- not found ----

    if (!item) {
        return (
            <div className={styles.container}>
                <div className={styles.detailCard}>
                    <div className={styles.notFound}>
                        <div className={styles.notFoundIcon}>404</div>
                        <p className={styles.notFoundText}>{t("ticketDetail.notFound.text", { type: getTypeLabel(entityType) })}</p>
                        <button className={styles.btnPrimary} onClick={() => navigate(getListPath(entityType))}>
                            {t("ticketDetail.notFound.back")}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const typeLabel = getTypeLabel(entityType);

    return (
        <div className={styles.container}>
            <div className={styles.detailCard}>
                {/* ======== Card Header ======== */}
                <div className={styles.cardHeader}>
                    <button className={styles.backBtn} onClick={() => navigate(getListPath(entityType))}>
                        <FaArrowLeft /> {t("ticketDetail.header.backToList", { type: typeLabel })}
                    </button>

                    <div className={styles.headerContent}>
                        <div className={styles.titleGroup}>
                            <div className={styles.titleRow}>
                                <span className={styles.typeBadge}>
                                    {getTypeIcon(entityType)}
                                    {typeLabel}
                                </span>
                                {editing && (
                                    <span style={{ fontSize: "12px", color: "var(--warning)", fontWeight: 500 }}>
                                        {t("ticketDetail.header.editing")}
                                    </span>
                                )}
                            </div>
                            <h1 className={styles.pageTitle}>{item.title}</h1>
                        </div>

                        <div className={styles.headerRight}>
                            {!editing ? (
                                <button className={styles.btnPrimary} onClick={() => setEditing(true)}>
                                    <FaEdit /> {t("ticketDetail.header.edit")}
                                </button>
                            ) : (
                                <div className={styles.formActions} style={{ marginTop: 0 }}>
                                    <button
                                        className={styles.btnSecondary}
                                        onClick={() => {
                                            setEditing(false);
                                            initForm(item);
                                        }}
                                    >
                                        <FaTimes /> {t("ticketDetail.header.cancel")}
                                    </button>
                                    <button className={styles.btnPrimary} onClick={handleSave} disabled={saving}>
                                        <FaSave /> {saving ? t("ticketDetail.header.saving") : t("ticketDetail.header.save")}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* ======== Edit Mode ======== */}
                {editing ? (
                    <div className={styles.editForm}>
                        <div>
                            {fieldLabel(t("ticketDetail.form.title"), true)}
                            <Input value={form.title || ""} onChange={(v) => setForm((p) => ({ ...p, title: v }))} size="large" />
                        </div>

                        <div className={styles.formRow}>
                            <div className={styles.formField}>
                                {fieldLabel(t("ticketDetail.form.status"))}
                                <CustomSelect
                                    name={t("ticketDetail.form.status")}
                                    options={
                                        entityType === "requirement"
                                            ? reqStatusOptions
                                            : entityType === "bug"
                                              ? bugStatusOptions
                                              : taskStatusOptions
                                    }
                                    value={
                                        (entityType === "requirement"
                                            ? reqStatusOptions
                                            : entityType === "bug"
                                              ? bugStatusOptions
                                              : taskStatusOptions
                                        ).find((o) => o.id === form.status) || null
                                    }
                                    onChange={(o) => setForm((p) => ({ ...p, status: (o?.id as string) || "" }))}
                                    hideBadge
                                />
                            </div>

                            {entityType === "bug" && (
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.severity"))}
                                    <CustomSelect
                                        name={t("ticketDetail.form.severity")}
                                        options={severityOptions}
                                        value={severityOptions.find((o) => o.id === form.severity) || null}
                                        onChange={(o) => setForm((p) => ({ ...p, severity: (o?.id as string) || "normal" }))}
                                        hideBadge
                                    />
                                </div>
                            )}

                            <div className={styles.formField}>
                                {fieldLabel(t("ticketDetail.form.priority"))}
                                <CustomSelect
                                    name={t("ticketDetail.form.priority")}
                                    options={entityType === "bug" ? bugPriorityOptions : priorityOptions}
                                    value={
                                        (entityType === "bug" ? bugPriorityOptions : priorityOptions).find(
                                            (o) => o.id === form.priority,
                                        ) || null
                                    }
                                    onChange={(o) => setForm((p) => ({ ...p, priority: (o?.id as string) || "" }))}
                                    hideBadge
                                />
                            </div>

                            <div className={styles.formField}>
                                {fieldLabel(t("ticketDetail.form.assignee"))}
                                <CustomSelect
                                    name={t("ticketDetail.form.assignee")}
                                    options={memberOptions}
                                    value={
                                        memberOptions.find((o) => o.id === form.assignee) ||
                                        (form.assignee ? { id: form.assignee, name: form.assignee, color: "#6c757d" } : null)
                                    }
                                    onChange={(o) => setForm((p) => ({ ...p, assignee: (o?.id as string) || "" }))}
                                    hideBadge
                                />
                            </div>
                        </div>

                        {entityType === "requirement" && (
                            <div className={styles.formRow}>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.iteration"))}
                                    <Input
                                        value={form.iteration || ""}
                                        onChange={(v) => setForm((p) => ({ ...p, iteration: v }))}
                                        size="large"
                                    />
                                </div>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.category"))}
                                    <Input
                                        value={form.category || ""}
                                        onChange={(v) => setForm((p) => ({ ...p, category: v }))}
                                        size="large"
                                    />
                                </div>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.source"))}
                                    <Input
                                        value={form.source || ""}
                                        onChange={(v) => setForm((p) => ({ ...p, source: v }))}
                                        size="large"
                                    />
                                </div>
                            </div>
                        )}
                        {entityType === "bug" && (
                            <div className={styles.formRow}>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.module"))}
                                    <Input
                                        value={form.module || ""}
                                        onChange={(v) => setForm((p) => ({ ...p, module: v }))}
                                        size="large"
                                    />
                                </div>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.environment"))}
                                    <Input
                                        value={form.environment || ""}
                                        onChange={(v) => setForm((p) => ({ ...p, environment: v }))}
                                        size="large"
                                    />
                                </div>
                            </div>
                        )}
                        {entityType === "task" && (
                            <div className={styles.formRow}>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.deadline"))}
                                    <DatePicker
                                        placeholder={t("ticketDetail.form.deadlinePlaceholder")}
                                        value={form.deadline ? new Date(form.deadline) : undefined}
                                        onChange={(date) =>
                                            setForm((p) => ({
                                                ...p,
                                                deadline: date
                                                    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
                                                    : "",
                                            }))
                                        }
                                        size="large"
                                        style={{ width: "100%" }}
                                    />
                                </div>
                                <div className={styles.formField}>
                                    {fieldLabel(t("ticketDetail.form.estimatedHours"))}
                                    <Input
                                        value={form.estimatedHours || ""}
                                        onChange={(v) => setForm((p) => ({ ...p, estimatedHours: v }))}
                                        size="large"
                                    />
                                </div>
                            </div>
                        )}

                        <div>
                            {fieldLabel(t("ticketDetail.form.description"))}
                            <textarea
                                className={styles.formTextarea}
                                value={form.description || ""}
                                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                                rows={6}
                            />
                        </div>

                        {entityType === "bug" && (
                            <div>
                                {fieldLabel(t("ticketDetail.form.stepsToReproduce"))}
                                <textarea
                                    className={styles.formTextarea}
                                    value={form.stepsToReproduce || ""}
                                    onChange={(e) => setForm((p) => ({ ...p, stepsToReproduce: e.target.value }))}
                                    rows={4}
                                />
                            </div>
                        )}
                    </div>
                ) : (
                    /* ======== View Mode ======== */
                    <div data-allow-copy="true">
                        {/* Status / Priority / Severity badges */}
                        <div className={styles.badgeStrip}>
                            {entityType === "requirement" && (
                                <>
                                    <span className={`${styles.badge} ${styles[`priority_${(item as Requirement).priority}`]}`}>
                                        {priorityText[(item as Requirement).priority]}
                                    </span>
                                    <span className={`${styles.badge} ${styles[`status_${(item as Requirement).status}`]}`}>
                                        {reqStatusText[(item as Requirement).status]}
                                    </span>
                                </>
                            )}
                            {entityType === "bug" && (
                                <>
                                    <span className={`${styles.badge} ${styles[`severity_${(item as Bug).severity}`]}`}>
                                        {severityText[(item as Bug).severity]}
                                    </span>
                                    <span className={`${styles.badge} ${styles[`priority_${(item as Bug).priority}`]}`}>
                                        {priorityText[(item as Bug).priority]}
                                    </span>
                                    <span className={`${styles.badge} ${styles[`status_${(item as Bug).status}`]}`}>
                                        {bugStatusText[(item as Bug).status]}
                                    </span>
                                </>
                            )}
                            {entityType === "task" && (
                                <>
                                    <span className={`${styles.badge} ${styles[`priority_${(item as Task).priority}`]}`}>
                                        {priorityText[(item as Task).priority]}
                                    </span>
                                    <span className={`${styles.badge} ${styles[`status_${(item as Task).status}`]}`}>
                                        {taskStatusText[(item as Task).status]}
                                    </span>
                                </>
                            )}
                        </div>

                        {/* Meta info cards */}
                        <div className={styles.metaGrid}>
                            {metaField(
                                t("ticketDetail.meta.assignee"),
                                <AssigneeDisplay name={item.assignee} avatar={(item as any).assigneeAvatar} />,
                            )}
                            {metaField(
                                t("ticketDetail.meta.creator"),
                                <AssigneeDisplay name={item.creator} avatar={(item as any).creatorAvatar} />,
                            )}
                            {metaField(
                                t("ticketDetail.meta.organization"),
                                orgNameMap[(item as any).organizationId] || (item as any).organizationId,
                            )}

                            {entityType === "requirement" && (
                                <>
                                    {metaField(t("ticketDetail.meta.iteration"), (item as Requirement).iteration)}
                                    {metaField(t("ticketDetail.meta.category"), (item as Requirement).category)}
                                    {metaField(t("ticketDetail.meta.source"), (item as Requirement).source)}
                                </>
                            )}
                            {entityType === "bug" && (
                                <>
                                    {metaField(t("ticketDetail.meta.module"), (item as Bug).module)}
                                    {metaField(t("ticketDetail.meta.relatedRequirement"), (item as Bug).relatedRequirementId)}
                                    {metaField(t("ticketDetail.meta.environment"), (item as Bug).environment)}
                                </>
                            )}
                            {entityType === "task" && (
                                <>
                                    {metaField(t("ticketDetail.meta.relatedRequirement"), (item as Task).requirementId)}
                                    {metaField(
                                        t("ticketDetail.meta.deadline"),
                                        (item as Task).deadline ? formatDateTime((item as Task).deadline) : "-",
                                    )}
                                    {metaField(t("ticketDetail.meta.estimatedHours"), `${(item as Task).estimatedHours}h`)}
                                </>
                            )}

                            {metaField(t("ticketDetail.meta.createdAt"), item.createdAt ? formatDateTime(item.createdAt) : "-")}
                            {metaField(t("ticketDetail.meta.updatedAt"), item.updatedAt ? formatDateTime(item.updatedAt) : "-")}
                        </div>

                        {/* Description */}
                        <div className={styles.sectionBlock}>
                            <div className={styles.sectionTitle}>{t("ticketDetail.section.description")}</div>
                            <MarkdownContent content={item.description || t("ticketDetail.section.noDescription")} />
                        </div>

                        {/* Steps to reproduce (bug only) */}
                        {entityType === "bug" && (item as Bug).stepsToReproduce && (
                            <div className={styles.sectionBlock}>
                                <div className={styles.sectionTitle}>{t("ticketDetail.section.stepsToReproduce")}</div>
                                <MarkdownContent content={(item as Bug).stepsToReproduce} />
                            </div>
                        )}
                    </div>
                )}
                <div className={styles.collaboration}>
                    <div className={styles.collabHeader}>
                        <div className={styles.collabTabs} role="tablist">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={collabTab === "comments"}
                                className={`${styles.collabTab} ${collabTab === "comments" ? styles.collabTabActive : ""}`}
                                onClick={() => setCollabTab("comments")}
                            >
                                <FaComment />
                                {t("ticketDetail.collaboration.comments")}
                                <span className={styles.tabCount}>
                                    {commentsLoading ? (item.commentCount ?? commentTotal) : commentTotal}
                                </span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={collabTab === "activities"}
                                className={`${styles.collabTab} ${collabTab === "activities" ? styles.collabTabActive : ""}`}
                                onClick={() => setCollabTab("activities")}
                            >
                                <FaClock />
                                {t("ticketDetail.collaboration.activities")}
                            </button>
                        </div>
                        <div className={styles.collabHeaderActions}>
                            <span className={styles.watcherCount}>
                                <FaBell />
                                {t("ticketDetail.collaboration.watcherCount", { count: item.watcherCount ?? 0 })}
                            </span>
                            <button
                                type="button"
                                className={`${styles.watchBtn} ${item.isWatching ? styles.watchBtnActive : ""}`}
                                aria-pressed={Boolean(item.isWatching)}
                                disabled={watchBusy}
                                onClick={() => void handleWatchToggle()}
                            >
                                <FaBell />
                                {item.isWatching ? t("ticketDetail.collaboration.watching") : t("ticketDetail.collaboration.watch")}
                            </button>
                        </div>
                    </div>

                    {collabLoadFailed && <div className={styles.collabError}>{t("ticketDetail.collaboration.loadFailed")}</div>}

                    {collabTab === "comments" ? (
                        <>
                            {commentsLoading ? (
                                <div className={styles.collabLoading}>{t("ticketDetail.collaboration.loading")}</div>
                            ) : (
                                <>
                                    <div className={styles.commentComposer}>
                                        {replyTarget && (
                                            <div className={styles.replyBanner}>
                                                <span>
                                                    {t("ticketDetail.collaboration.replyingTo", {
                                                        name: replyTarget.author.name || "?",
                                                    })}
                                                </span>
                                                <button type="button" onClick={() => setReplyTarget(null)}>
                                                    <FaTimes />
                                                    {t("ticketDetail.collaboration.cancelReply")}
                                                </button>
                                            </div>
                                        )}
                                        <textarea
                                            ref={commentInputRef}
                                            className={styles.commentTextarea}
                                            value={newComment}
                                            onChange={(event) => setNewComment(event.target.value)}
                                            placeholder={
                                                replyTarget
                                                    ? t("ticketDetail.collaboration.replyPlaceholder", {
                                                          name: replyTarget.author.name || "?",
                                                      })
                                                    : t("ticketDetail.collaboration.inputPlaceholder")
                                            }
                                            disabled={commentSubmitting}
                                            rows={4}
                                        />
                                        <div className={styles.composerFooter}>
                                            <div className={styles.mentionArea}>
                                                <button
                                                    type="button"
                                                    className={styles.mentionBtn}
                                                    aria-expanded={mentionOpen}
                                                    onClick={() => setMentionOpen((previous) => !previous)}
                                                >
                                                    @ {t("ticketDetail.collaboration.mention")}
                                                </button>
                                                {selectedMentions.map((member) => (
                                                    <span className={styles.mentionChip} key={member.id}>
                                                        @{member.name}
                                                        <button
                                                            type="button"
                                                            aria-label={`${t("ticketDetail.collaboration.removeMention")} ${member.name}`}
                                                            onClick={() => toggleSelectedMention(member)}
                                                        >
                                                            <FaTimes />
                                                        </button>
                                                    </span>
                                                ))}
                                                {mentionOpen && (
                                                    <div className={styles.mentionPicker} role="listbox" aria-multiselectable="true">
                                                        <div className={styles.mentionPickerHeader}>
                                                            {t("ticketDetail.collaboration.mentionHint")}
                                                        </div>
                                                        {mentionableMembers.length === 0 ? (
                                                            <div className={styles.mentionPickerEmpty}>
                                                                {t("ticketDetail.collaboration.noMentionableMembers")}
                                                            </div>
                                                        ) : (
                                                            mentionableMembers.map((member) => {
                                                                const selected = selectedMentions.some(
                                                                    (item) => item.id === member.id,
                                                                );
                                                                return (
                                                                    <button
                                                                        type="button"
                                                                        role="option"
                                                                        aria-selected={selected}
                                                                        key={member.id}
                                                                        className={`${styles.mentionOption} ${selected ? styles.mentionOptionSelected : ""}`}
                                                                        onClick={() => toggleSelectedMention(member)}
                                                                    >
                                                                        <Avatar
                                                                            src={member.avatar}
                                                                            name={member.name || "?"}
                                                                            size={24}
                                                                        />
                                                                        <span>{member.name || "?"}</span>
                                                                        {selected && <FaCheck className={styles.mentionCheck} />}
                                                                    </button>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                )}
                                                <span
                                                    className={
                                                        countCharacters(newComment) > COMMENT_MAX_LENGTH
                                                            ? styles.charOver
                                                            : styles.charCount
                                                    }
                                                >
                                                    {countCharacters(newComment)} / {COMMENT_MAX_LENGTH}
                                                </span>
                                            </div>
                                            <button
                                                type="button"
                                                className={`${styles.btnPrimary} ${styles.submitBtn}`}
                                                disabled={commentSubmitting}
                                                onClick={() => void handleCreateComment()}
                                            >
                                                <FaPaperPlane />
                                                {commentSubmitting
                                                    ? t("ticketDetail.collaboration.submitting")
                                                    : t("ticketDetail.collaboration.submit")}
                                            </button>
                                        </div>
                                    </div>

                                    {comments.length === 0 ? (
                                        <div className={styles.collabEmpty}>{t("ticketDetail.collaboration.noComments")}</div>
                                    ) : (
                                        <div className={styles.commentList}>
                                            {comments.map((comment) => {
                                                const isEditing = editingCommentId === comment.id;
                                                const isSaving = commentSavingId === comment.id;
                                                const isDeleting = commentDeletingId === comment.id;
                                                return (
                                                    <article
                                                        key={comment.id}
                                                        id={`ticket-comment-${comment.id}`}
                                                        className={`${styles.commentItem} ${
                                                            highlightedCommentId === comment.id ? styles.commentHighlight : ""
                                                        }`}
                                                    >
                                                        <Avatar
                                                            src={comment.author.avatar}
                                                            name={comment.author.name || "?"}
                                                            size={36}
                                                        />
                                                        <div className={styles.commentBody}>
                                                            <div className={styles.commentHead}>
                                                                <div className={styles.commentAuthorLine}>
                                                                    <span className={styles.commentAuthor}>
                                                                        {comment.author.name || "?"}
                                                                    </span>
                                                                    <span className={styles.commentTime}>
                                                                        <FaClock />
                                                                        {formatDateTime(comment.createdAt)}
                                                                    </span>
                                                                    {comment.edited && (
                                                                        <span className={styles.commentEdited}>
                                                                            {t("ticketDetail.collaboration.edited")}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {!isEditing && (
                                                                    <div className={styles.commentActions}>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.commentActionBtn}
                                                                            onClick={() => startReply(comment)}
                                                                        >
                                                                            {t("ticketDetail.collaboration.reply")}
                                                                        </button>
                                                                        {comment.canEdit && (
                                                                            <button
                                                                                type="button"
                                                                                className={styles.commentActionBtn}
                                                                                onClick={() => startEditComment(comment)}
                                                                            >
                                                                                <FaEdit />
                                                                                {t("ticketDetail.collaboration.edit")}
                                                                            </button>
                                                                        )}
                                                                        {comment.canDelete && (
                                                                            <button
                                                                                type="button"
                                                                                className={`${styles.commentActionBtn} ${styles.commentActionDanger}`}
                                                                                disabled={isDeleting}
                                                                                onClick={() => void handleDeleteComment(comment)}
                                                                            >
                                                                                <FaTrash />
                                                                                {t("ticketDetail.collaboration.delete")}
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {comment.replyTo && (
                                                                <div className={styles.replyPreview}>
                                                                    <strong>@{comment.replyTo.author.name || "?"}</strong>
                                                                    {comment.replyTo.content}
                                                                </div>
                                                            )}

                                                            {isEditing ? (
                                                                <div className={styles.commentEdit}>
                                                                    <textarea
                                                                        className={styles.commentTextarea}
                                                                        value={editContent}
                                                                        onChange={(event) => setEditContent(event.target.value)}
                                                                        rows={3}
                                                                        disabled={isSaving}
                                                                    />
                                                                    <div className={styles.commentEditFooter}>
                                                                        <div className={styles.mentionArea}>
                                                                            <button
                                                                                type="button"
                                                                                className={styles.mentionBtn}
                                                                                aria-expanded={editMentionOpen}
                                                                                onClick={() =>
                                                                                    setEditMentionOpen((previous) => !previous)
                                                                                }
                                                                            >
                                                                                @ {t("ticketDetail.collaboration.mention")}
                                                                            </button>
                                                                            {editMentions.map((member) => (
                                                                                <span className={styles.mentionChip} key={member.id}>
                                                                                    @{member.name}
                                                                                    <button
                                                                                        type="button"
                                                                                        aria-label={`${t("ticketDetail.collaboration.removeMention")} ${member.name}`}
                                                                                        onClick={() => toggleEditMention(member)}
                                                                                    >
                                                                                        <FaTimes />
                                                                                    </button>
                                                                                </span>
                                                                            ))}
                                                                            {editMentionOpen && (
                                                                                <div
                                                                                    className={styles.mentionPicker}
                                                                                    role="listbox"
                                                                                    aria-multiselectable="true"
                                                                                >
                                                                                    <div className={styles.mentionPickerHeader}>
                                                                                        {t("ticketDetail.collaboration.mentionHint")}
                                                                                    </div>
                                                                                    {mentionableMembers.length === 0 ? (
                                                                                        <div className={styles.mentionPickerEmpty}>
                                                                                            {t(
                                                                                                "ticketDetail.collaboration.noMentionableMembers",
                                                                                            )}
                                                                                        </div>
                                                                                    ) : (
                                                                                        mentionableMembers.map((member) => {
                                                                                            const selected = editMentions.some(
                                                                                                (item) => item.id === member.id,
                                                                                            );
                                                                                            return (
                                                                                                <button
                                                                                                    type="button"
                                                                                                    role="option"
                                                                                                    aria-selected={selected}
                                                                                                    key={member.id}
                                                                                                    className={`${styles.mentionOption} ${
                                                                                                        selected
                                                                                                            ? styles.mentionOptionSelected
                                                                                                            : ""
                                                                                                    }`}
                                                                                                    onClick={() =>
                                                                                                        toggleEditMention(member)
                                                                                                    }
                                                                                                >
                                                                                                    <Avatar
                                                                                                        src={member.avatar}
                                                                                                        name={member.name || "?"}
                                                                                                        size={24}
                                                                                                    />
                                                                                                    <span>{member.name || "?"}</span>
                                                                                                    {selected && (
                                                                                                        <FaCheck
                                                                                                            className={
                                                                                                                styles.mentionCheck
                                                                                                            }
                                                                                                        />
                                                                                                    )}
                                                                                                </button>
                                                                                            );
                                                                                        })
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                        <div className={styles.commentEditActions}>
                                                                            <button
                                                                                type="button"
                                                                                className={styles.btnSecondary}
                                                                                disabled={isSaving}
                                                                                onClick={cancelEditComment}
                                                                            >
                                                                                {t("ticketDetail.collaboration.cancel")}
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                className={styles.btnPrimary}
                                                                                disabled={isSaving}
                                                                                onClick={() => void handleUpdateComment(comment)}
                                                                            >
                                                                                <FaSave />
                                                                                {isSaving
                                                                                    ? t("ticketDetail.header.saving")
                                                                                    : t("ticketDetail.collaboration.save")}
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <div className={styles.commentContent}>
                                                                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                                                        {comment.content}
                                                                    </ReactMarkdown>
                                                                </div>
                                                            )}

                                                            {comment.mentions.length > 0 && (
                                                                <div className={styles.commentMentions}>
                                                                    <span>{t("ticketDetail.collaboration.mention")}：</span>
                                                                    {comment.mentions.map((mention) => (
                                                                        <span
                                                                            key={`${comment.id}-${mention.userId}`}
                                                                            className={styles.commentMentionChip}
                                                                        >
                                                                            @{mention.name}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </article>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {commentsHasMore && (
                                        <button
                                            type="button"
                                            className={styles.loadMoreBtn}
                                            disabled={commentsLoadingMore}
                                            onClick={() => void loadMoreComments()}
                                        >
                                            {commentsLoadingMore
                                                ? t("ticketDetail.collaboration.loadingMore")
                                                : t("ticketDetail.collaboration.loadMore")}
                                        </button>
                                    )}
                                </>
                            )}
                        </>
                    ) : activitiesLoading ? (
                        <div className={styles.collabLoading}>{t("ticketDetail.collaboration.loading")}</div>
                    ) : activities.length === 0 ? (
                        <div className={styles.collabEmpty}>{t("ticketDetail.collaboration.noActivities")}</div>
                    ) : (
                        <>
                            <div className={styles.activityList}>
                                {activities.map((activity) => (
                                    <div className={styles.activityItem} key={activity.id}>
                                        <Avatar src={activity.actor.avatar} name={activity.actor.name || "?"} size={32} />
                                        <div className={styles.activityBody}>
                                            <div className={styles.activityText}>{getActivityText(activity)}</div>
                                            <div className={styles.activityTime}>
                                                <FaClock />
                                                {formatDateTime(activity.createdAt)}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            {activitiesHasMore && (
                                <button
                                    type="button"
                                    className={styles.loadMoreBtn}
                                    disabled={activitiesLoadingMore}
                                    onClick={() => void loadMoreActivities()}
                                >
                                    {activitiesLoadingMore
                                        ? t("ticketDetail.collaboration.loadingMore")
                                        : t("ticketDetail.collaboration.loadMore")}
                                </button>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default TicketDetail;
