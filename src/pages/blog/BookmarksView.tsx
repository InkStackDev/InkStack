import React from "react";
import { useTranslation } from "react-i18next";
import {
    FaFolder,
    FaBookmark,
    FaRegClock,
    FaRegEye,
    FaRegUser,
    FaTrash,
    FaCheck,
    FaCheckCircle,
    FaRegBookmark,
    FaInbox,
} from "react-icons/fa";
import bmStyles from "./Bookmarks.module.css";
import pcStyles from "@/pages/personal/PersonalCenter.module.css";
import Loading from "@/components/loading/Loading";
import { formatDateTime } from "@/utils/Utils";
import type { BookmarkedArticle, BookmarkFolder, ReadLaterArticle } from "@/services/BookmarkService";

export type BookmarksTabKey = "collections" | "readlater";

export interface BookmarksViewProps {
    tab: BookmarksTabKey;
    onTabChange: (tab: BookmarksTabKey) => void;
    folders: BookmarkFolder[];
    foldersLoading: boolean;
    activeFolder: number;
    onFolderChange: (folderId: number) => void;
    articles: BookmarkedArticle[];
    articlesLoading: boolean;
    readLater: ReadLaterArticle[];
    readLaterLoading: boolean;
    getFolderLabel: (folder: BookmarkFolder) => string;
    onRemoveBookmark: (articleId: string) => void;
    onToggleRead: (article: ReadLaterArticle) => void;
    onRemoveReadLater: (articleId: string) => void;
}

const COVER_GRADIENTS = [
    "linear-gradient(135deg, #f97316, #ef4444)",
    "linear-gradient(135deg, #6366f1, #8b5cf6)",
    "linear-gradient(135deg, #0ea5e9, #22d3ee)",
    "linear-gradient(135deg, #10b981, #84cc16)",
    "linear-gradient(135deg, #f43f5e, #fb7185)",
    "linear-gradient(135deg, #a855f7, #6366f1)",
];

const getCoverStyle = (key: string): React.CSSProperties => {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
        hash = (hash * 31 + key.charCodeAt(i)) % 997;
    }
    return { background: COVER_GRADIENTS[hash % COVER_GRADIENTS.length] };
};

const formatDate = (timestamp: number): string => {
    if (!timestamp) {
        return "-";
    }
    return formatDateTime(timestamp).slice(0, 10);
};

const BookmarksView: React.FC<BookmarksViewProps> = ({
    tab,
    onTabChange,
    folders,
    foldersLoading,
    activeFolder,
    onFolderChange,
    articles,
    articlesLoading,
    readLater,
    readLaterLoading,
    getFolderLabel,
    onRemoveBookmark,
    onToggleRead,
    onRemoveReadLater,
}) => {
    const { t } = useTranslation("blog");
    const unreadCount = readLater.filter((item) => !item.isRead).length;
    const activeFolderInfo = folders.find((folder) => folder.id === activeFolder);

    const renderEmpty = (icon: React.ReactNode, title: string, desc: string) => (
        <div className={bmStyles.empty}>
            <span className={bmStyles.emptyIcon}>{icon}</span>
            <p className={bmStyles.emptyTitle}>{title}</p>
            <p className={bmStyles.emptyDesc}>{desc}</p>
        </div>
    );

    return (
        <div className={pcStyles.contentSection}>
            <div className={pcStyles.sectionHeader}>
                <div className={bmStyles.headText}>
                    <h2>{t("title")}</h2>
                    <p className={bmStyles.headDesc}>
                        {tab === "collections"
                            ? t("summary", { folders: folders.length, articles: activeFolderInfo?.articleCount ?? articles.length })
                            : t("readLaterSummary", { total: readLater.length, unread: unreadCount })}
                    </p>
                </div>
                <div className={bmStyles.tabBar}>
                    <button
                        className={`${bmStyles.tab} ${tab === "collections" ? bmStyles.tabActive : ""}`}
                        onClick={() => onTabChange("collections")}
                    >
                        <FaFolder /> {t("bookmarksTab")}
                    </button>
                    <button
                        className={`${bmStyles.tab} ${tab === "readlater" ? bmStyles.tabActive : ""}`}
                        onClick={() => onTabChange("readlater")}
                    >
                        <FaBookmark /> {t("readLaterTab")}
                        {unreadCount > 0 && <span className={bmStyles.tabCount}>{unreadCount}</span>}
                    </button>
                </div>
            </div>

            {tab === "collections" && (
                <div className={bmStyles.layout}>
                    <aside className={bmStyles.folderPanel}>
                        <div className={bmStyles.folderPanelHead}>
                            <span>{t("folderPanelTitle")}</span>
                        </div>
                        <div className={bmStyles.folderList}>
                            {foldersLoading ? (
                                <div className={bmStyles.folderLoading}>
                                    <Loading size="small" inline />
                                </div>
                            ) : (
                                folders.map((folder) => (
                                    <button
                                        key={folder.id}
                                        className={`${bmStyles.folderItem} ${activeFolder === folder.id ? bmStyles.folderActive : ""}`}
                                        onClick={() => onFolderChange(folder.id)}
                                    >
                                        <FaFolder className={bmStyles.folderIcon} />
                                        <span className={bmStyles.folderName}>{getFolderLabel(folder)}</span>
                                        <span className={bmStyles.folderCount}>{folder.articleCount}</span>
                                    </button>
                                ))
                            )}
                        </div>
                    </aside>

                    <div className={bmStyles.list}>
                        {articlesLoading ? (
                            <div className={bmStyles.listState}>
                                <Loading size="medium" text={t("loading")} />
                            </div>
                        ) : articles.length === 0 ? (
                            renderEmpty(<FaRegBookmark />, t("emptyFolderTitle"), t("emptyFolder"))
                        ) : (
                            articles.map((article) => (
                                <article key={article.id} className={bmStyles.row}>
                                    <span className={bmStyles.thumb} style={getCoverStyle(`${article.category}-${article.title}`)}>
                                        <FaBookmark />
                                    </span>
                                    <div className={bmStyles.rowMain}>
                                        <h3 className={bmStyles.articleTitle}>{article.title}</h3>
                                        {article.summary && <p className={bmStyles.articleSummary}>{article.summary}</p>}
                                        <div className={bmStyles.articleMeta}>
                                            <span className={bmStyles.metaItem}>
                                                <FaRegUser /> {article.author || "-"}
                                            </span>
                                            <span className={bmStyles.metaItem}>
                                                <FaRegClock /> {formatDate(article.date)}
                                            </span>
                                            <span className={bmStyles.metaItem}>
                                                <FaRegEye /> {article.views}
                                            </span>
                                            {article.category && <span className={bmStyles.categoryTag}>{article.category}</span>}
                                        </div>
                                    </div>
                                    <div className={bmStyles.rowActions}>
                                        <button
                                            className={bmStyles.actionBtn}
                                            title={t("removeFromFolder")}
                                            onClick={() => onRemoveBookmark(article.id)}
                                        >
                                            <FaTrash />
                                            <span>{t("remove")}</span>
                                        </button>
                                    </div>
                                </article>
                            ))
                        )}
                    </div>
                </div>
            )}

            {tab === "readlater" && (
                <div className={bmStyles.list}>
                    {readLaterLoading ? (
                        <div className={bmStyles.listState}>
                            <Loading size="medium" text={t("loading")} />
                        </div>
                    ) : readLater.length === 0 ? (
                        renderEmpty(<FaInbox />, t("emptyReadLaterTitle"), t("emptyReadLater"))
                    ) : (
                        readLater.map((article) => (
                            <article key={article.id} className={`${bmStyles.row} ${article.isRead ? bmStyles.rowRead : ""}`}>
                                <span className={bmStyles.thumb} style={getCoverStyle(`${article.category}-${article.title}`)}>
                                    {article.isRead ? <FaCheck /> : <FaBookmark />}
                                </span>
                                <div className={bmStyles.rowMain}>
                                    <h3 className={bmStyles.articleTitle}>
                                        {article.title}
                                        {article.isRead && <span className={bmStyles.readTag}>{t("read")}</span>}
                                    </h3>
                                    {article.summary && <p className={bmStyles.articleSummary}>{article.summary}</p>}
                                    <div className={bmStyles.articleMeta}>
                                        <span className={bmStyles.metaItem}>
                                            <FaRegClock /> {t("addedAt", { date: formatDate(article.addedAt) })}
                                        </span>
                                        <span className={bmStyles.metaItem}>
                                            <FaRegUser /> {article.author || "-"}
                                        </span>
                                    </div>
                                </div>
                                <div className={bmStyles.rowActions}>
                                    <button
                                        className={`${bmStyles.actionBtn} ${article.isRead ? bmStyles.actionBtnActive : ""}`}
                                        title={article.isRead ? t("markUnread") : t("markRead")}
                                        onClick={() => onToggleRead(article)}
                                    >
                                        <FaCheckCircle />
                                        <span>{article.isRead ? t("markUnread") : t("markRead")}</span>
                                    </button>
                                    <button
                                        className={bmStyles.actionBtn}
                                        title={t("remove")}
                                        onClick={() => onRemoveReadLater(article.id)}
                                    >
                                        <FaTrash />
                                    </button>
                                </div>
                            </article>
                        ))
                    )}
                </div>
            )}
        </div>
    );
};

export default BookmarksView;
