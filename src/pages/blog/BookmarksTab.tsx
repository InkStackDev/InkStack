import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import message from "@/components/message/Message";
import BookmarksView, { type BookmarksTabKey } from "./BookmarksView";
import { BookmarkService, type BookmarkedArticle, type BookmarkFolder, type ReadLaterArticle } from "@/services/BookmarkService";

const BookmarksTab: React.FC = () => {
    const { t } = useTranslation("blog");
    const [tab, setTab] = useState<BookmarksTabKey>("collections");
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

    return (
        <BookmarksView
            tab={tab}
            onTabChange={setTab}
            folders={folders}
            foldersLoading={foldersLoading}
            activeFolder={activeFolder}
            onFolderChange={setActiveFolder}
            articles={articles}
            articlesLoading={articlesLoading}
            readLater={readLater}
            readLaterLoading={readLaterLoading}
            getFolderLabel={getFolderLabel}
            onRemoveBookmark={(articleId) => void removeFromFolder(articleId)}
            onToggleRead={(article) => void toggleRead(article)}
            onRemoveReadLater={(articleId) => void removeReadLater(articleId)}
        />
    );
};

export default BookmarksTab;
