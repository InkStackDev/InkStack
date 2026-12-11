import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import message from "@/components/message/Message";
import { confirm } from "@/components/confirm/Confirm";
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

    const createFolder = async (name: string): Promise<boolean> => {
        try {
            const folder = await BookmarkService.createFolder(name);
            message.success(t("message.folderCreated"));
            setRefreshKey((key) => key + 1);
            setActiveFolder(folder.id);
            return true;
        } catch {
            return false;
        }
    };

    const renameFolder = async (folderId: number, name: string): Promise<boolean> => {
        try {
            await BookmarkService.renameFolder(folderId, name);
            message.success(t("message.folderRenamed"));
            setRefreshKey((key) => key + 1);
            return true;
        } catch {
            return false;
        }
    };

    const deleteFolder = async (folder: BookmarkFolder) => {
        const ok = await confirm({
            title: t("folderDeleteTitle"),
            content: t("folderDeleteContent", { name: folder.name, count: folder.articleCount }),
            confirmText: t("deleteFolder"),
            cancelText: t("cancel"),
        });
        if (!ok) {
            return;
        }
        try {
            const result = await BookmarkService.deleteFolder(folder.id);
            message.success(t("message.folderDeleted", { count: result.movedBookmarks }));
            if (activeFolder === folder.id) {
                setActiveFolder(0);
            }
            setRefreshKey((key) => key + 1);
        } catch {
            // 错误提示由 Http 拦截器统一处理
        }
    };

    const moveBookmark = async (articleId: string, fromFolderId: number, toFolderId: number): Promise<boolean> => {
        if (fromFolderId <= 0) {
            return false;
        }
        try {
            await BookmarkService.moveBookmark(articleId, fromFolderId, toFolderId);
            const target = folders.find((folder) => folder.id === toFolderId);
            message.success(
                t("message.moved", {
                    name: toFolderId === 0 ? t("folders.uncategorized") : (target?.name ?? ""),
                }),
            );
            setRefreshKey((key) => key + 1);
            return true;
        } catch {
            return false;
        }
    };

    const removeFromFolder = async (articleId: string, title: string) => {
        const ok = await confirm({
            title: activeFolder > 0 ? t("bookmarkRemoveTitle") : t("bookmarkDeleteTitle"),
            content: activeFolder > 0 ? t("bookmarkRemoveContent", { title }) : t("bookmarkDeleteContent", { title }),
            confirmText: t("remove"),
            cancelText: t("cancel"),
        });
        if (!ok) {
            return;
        }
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

    const removeReadLater = async (articleId: string, title: string) => {
        const ok = await confirm({
            title: t("readLaterRemoveTitle"),
            content: t("readLaterRemoveContent", { title }),
            confirmText: t("remove"),
            cancelText: t("cancel"),
        });
        if (!ok) {
            return;
        }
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
            onRemoveBookmark={(articleId, title) => void removeFromFolder(articleId, title)}
            onMoveBookmark={moveBookmark}
            onToggleRead={(article) => void toggleRead(article)}
            onRemoveReadLater={(articleId, title) => void removeReadLater(articleId, title)}
            onCreateFolder={createFolder}
            onRenameFolder={renameFolder}
            onDeleteFolder={(folder) => void deleteFolder(folder)}
        />
    );
};

export default BookmarksTab;
