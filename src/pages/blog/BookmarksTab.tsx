import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FaFolder, FaBookmark, FaRegClock, FaRegEye, FaRegUser, FaTrash, FaCheck, FaRegBookmark } from "react-icons/fa";
import styles from "./BlogPage.module.css";
import bmStyles from "./Bookmarks.module.css";
import message from "@/components/message/Message";
import Loading from "@/components/loading/Loading";
import { formatDateTime } from "@/utils/Utils";
import { BookmarkService, type BookmarkedArticle, type BookmarkFolder, type ReadLaterArticle } from "@/services/BookmarkService";

type Tab = "collections" | "readlater";

const formatDate = (timestamp: number): string => {
    if (!timestamp) {
        return "-";
    }
    return formatDateTime(timestamp).slice(0, 10);
};

const BookmarksTab: React.FC = () => {
    const { t } = useTranslation("blog");
    const [tab, setTab] = useState<Tab>("collections");
    const [activeFolder, setActiveFolder] = useState(0);
    const [folders, setFolders] = useState<BookmarkFolder[]>([]);
    const [articles, setArticles] = useState<BookmarkedArticle[]>([]);
    const [readLater, setReadLater] = useState<ReadLaterArticle[]>([]);
    const [foldersLoading, setFoldersLoading] = useState(true);
    const [articlesLoading, setArticlesLoading] = useState(true);
    const [readLaterLoading, setReadLaterLoading] = useState(true);
    const [refreshKey, setRefreshKey] = useState(0);

    const getFolderLabel = useCallback(
        (folder: BookmarkFolder) => {
            if (!folder.name) {
                return t("folders.all");
            }
            return folder.name;
        },
        [t],
    );

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const list = await BookmarkService.getFolders();
                if (!cancelled) {
                    setFolders(list);
                }
            } catch {
                // 错误提示由 Http 拦截器统一处理
            } finally {
                if (!cancelled) {
                    setFoldersLoading(false);
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [refreshKey]);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            setArticlesLoading(true);
            try {
                const result = await BookmarkService.getBookmarks(activeFolder);
                if (!cancelled) {
                    setArticles(result.list);
                }
            } catch {
                if (!cancelled) {
                    setArticles([]);
                }
            } finally {
                if (!cancelled) {
                    setArticlesLoading(false);
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [activeFolder, refreshKey]);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const result = await BookmarkService.getReadLater();
                if (!cancelled) {
                    setReadLater(result.list);
                }
            } catch {
                if (!cancelled) {
                    setReadLater([]);
                }
            } finally {
                if (!cancelled) {
                    setReadLaterLoading(false);
                }
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [refreshKey]);

    const removeFromFolder = async (articleId: string) => {
        try {
            await BookmarkService.removeBookmark(articleId, activeFolder > 0 ? activeFolder : undefined);
            message.success(t("message.removedFromFolder"));
            setRefreshKey((key) => key + 1);
        } catch {
            // 错误提示由 Http 拦截器统一处理
        }
    };

    const toggleRead = async (article: ReadLaterArticle) => {
        const nextRead = !article.isRead;
        setReadLater((prev) => prev.map((item) => (item.id === article.id ? { ...item, isRead: nextRead } : item)));
        try {
            await BookmarkService.setReadLaterRead(article.id, nextRead);
        } catch {
            setReadLater((prev) => prev.map((item) => (item.id === article.id ? { ...item, isRead: article.isRead } : item)));
        }
    };

    const removeReadLater = async (articleId: string) => {
        try {
            await BookmarkService.removeReadLater(articleId);
            setReadLater((prev) => prev.filter((item) => item.id !== articleId));
            message.success(t("message.removed"));
        } catch {
            // 错误提示由 Http 拦截器统一处理
        }
    };

    const unreadCount = readLater.filter((item) => !item.isRead).length;

    return (
        <div className={styles.tabWrap}>
            <div className={styles.tabs}>
                <button
                    className={`${styles.tab} ${tab === "collections" ? styles.tabActive : ""}`}
                    onClick={() => setTab("collections")}
                >
                    <FaFolder style={{ marginRight: 6 }} /> {t("bookmarksTab")}
                </button>
                <button className={`${styles.tab} ${tab === "readlater" ? styles.tabActive : ""}`} onClick={() => setTab("readlater")}>
                    <FaBookmark style={{ marginRight: 6 }} /> {t("readLaterTab")}
                    <span className={styles.tabCount}>{unreadCount}</span>
                </button>
            </div>

            {tab === "collections" && (
                <div className={bmStyles.layout}>
                    <aside className={bmStyles.folderList}>
                        {foldersLoading && <Loading size="small" inline />}
                        {!foldersLoading &&
                            folders.map((folder) => (
                                <button
                                    key={folder.id}
                                    className={`${bmStyles.folderItem} ${activeFolder === folder.id ? bmStyles.folderActive : ""}`}
                                    onClick={() => setActiveFolder(folder.id)}
                                >
                                    <FaFolder />
                                    <span className={bmStyles.folderName}>{getFolderLabel(folder)}</span>
                                    <span className={bmStyles.folderCount}>{folder.articleCount}</span>
                                </button>
                            ))}
                    </aside>
                    <div className={styles.articleList}>
                        {articlesLoading && (
                            <div className={styles.empty}>
                                <Loading size="small" />
                            </div>
                        )}
                        {!articlesLoading &&
                            articles.map((article) => (
                                <div key={article.id} className={bmStyles.row}>
                                    <div className={bmStyles.rowMain}>
                                        <h3 className={styles.articleTitle}>{article.title}</h3>
                                        <p className={styles.articleSummary}>{article.summary}</p>
                                        <div className={styles.articleMeta}>
                                            <span className={styles.metaItem}>
                                                <FaRegUser /> {article.author || "-"}
                                            </span>
                                            <span className={styles.metaItem}>{formatDate(article.date)}</span>
                                            <span className={styles.metaItem}>
                                                <FaRegEye /> {article.views}
                                            </span>
                                        </div>
                                    </div>
                                    <button
                                        className={bmStyles.iconBtn}
                                        title={t("removeFromFolder")}
                                        onClick={() => void removeFromFolder(article.id)}
                                    >
                                        <FaTrash />
                                    </button>
                                </div>
                            ))}
                        {!articlesLoading && articles.length === 0 && (
                            <div className={styles.empty}>
                                <div className={styles.emptyIcon}>
                                    <FaRegBookmark />
                                </div>
                                {t("emptyFolder")}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {tab === "readlater" && (
                <div className={styles.articleList}>
                    {readLaterLoading && (
                        <div className={styles.empty}>
                            <Loading size="small" />
                        </div>
                    )}
                    {!readLaterLoading &&
                        readLater.map((article) => (
                            <div key={article.id} className={`${bmStyles.row} ${article.isRead ? bmStyles.rowRead : ""}`}>
                                <div className={bmStyles.rowMain}>
                                    <h3 className={styles.articleTitle}>{article.title}</h3>
                                    <p className={styles.articleSummary}>{article.summary}</p>
                                    <div className={styles.articleMeta}>
                                        <span className={styles.metaItem}>
                                            <FaRegClock /> {t("addedAt", { date: formatDate(article.addedAt) })}
                                        </span>
                                        {article.isRead && <span className={bmStyles.readTag}>{t("read")}</span>}
                                    </div>
                                </div>
                                <div className={bmStyles.rowActions}>
                                    <button
                                        className={`${bmStyles.iconBtn} ${article.isRead ? bmStyles.iconActive : ""}`}
                                        title={article.isRead ? t("markUnread") : t("markRead")}
                                        onClick={() => void toggleRead(article)}
                                    >
                                        <FaCheck />
                                    </button>
                                    <button
                                        className={bmStyles.iconBtn}
                                        title={t("remove")}
                                        onClick={() => void removeReadLater(article.id)}
                                    >
                                        <FaTrash />
                                    </button>
                                </div>
                            </div>
                        ))}
                    {!readLaterLoading && readLater.length === 0 && (
                        <div className={styles.empty}>
                            <div className={styles.emptyIcon}>
                                <FaBookmark />
                            </div>
                            {t("emptyReadLater")}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default BookmarksTab;
