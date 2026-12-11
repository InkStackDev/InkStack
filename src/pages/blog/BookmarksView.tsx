import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import CustomSelect from "@/components/customSelect/CustomSelect";
import {
    FaFolder,
    FaBookmark,
    FaRegEye,
    FaTrash,
    FaCheckCircle,
    FaRegBookmark,
    FaInbox,
    FaPlus,
    FaPen,
    FaTrashAlt,
    FaShareAlt,
    FaRegHeart,
    FaSearch,
} from "react-icons/fa";
import bmStyles from "./Bookmarks.module.css";
import pcStyles from "@/pages/personal/PersonalCenter.module.css";
import Loading from "@/components/loading/Loading";
import Modal from "@/components/modal/Modal";
import Input from "@/components/input/Input";
import Button from "@/components/button/Button";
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
    onRemoveBookmark: (articleId: string, title: string) => void;
    onMoveBookmark: (articleId: string, fromFolderId: number, toFolderId: number) => Promise<boolean>;
    onToggleRead: (article: ReadLaterArticle) => void;
    onRemoveReadLater: (articleId: string, title: string) => void;
    onCreateFolder: (name: string) => Promise<boolean>;
    onRenameFolder: (folderId: number, name: string) => Promise<boolean>;
    onDeleteFolder: (folder: BookmarkFolder) => void;
}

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
    onMoveBookmark,
    onToggleRead,
    onRemoveReadLater,
    onCreateFolder,
    onRenameFolder,
    onDeleteFolder,
}) => {
    const { t } = useTranslation("blog");
    const unreadCount = readLater.filter((item) => !item.isRead).length;
    const activeFolderInfo = folders.find((folder) => folder.id === activeFolder);

    const [editingFolder, setEditingFolder] = useState<BookmarkFolder | null>(null);
    const [folderModalVisible, setFolderModalVisible] = useState(false);
    const [folderName, setFolderName] = useState("");
    const [savingFolder, setSavingFolder] = useState(false);
    const [movingArticle, setMovingArticle] = useState<BookmarkedArticle | null>(null);
    const [moveFrom, setMoveFrom] = useState<number | null>(null);
    const [moveTarget, setMoveTarget] = useState<number | null>(null);
    const [moving, setMoving] = useState(false);

    useEffect(() => {
        if (!folderModalVisible) {
            setFolderName("");
            setEditingFolder(null);
        }
    }, [folderModalVisible]);

    const openCreateFolder = () => {
        setEditingFolder(null);
        setFolderName("");
        setFolderModalVisible(true);
    };

    const openRenameFolder = (folder: BookmarkFolder) => {
        setEditingFolder(folder);
        setFolderName(folder.name);
        setFolderModalVisible(true);
    };

    const closeMoveModal = () => {
        if (moving) {
            return;
        }
        setMovingArticle(null);
        setMoveFrom(null);
        setMoveTarget(null);
    };

    const effectiveFrom = activeFolder > 0 ? activeFolder : moveFrom;
    const sourceOptions = folders.filter((folder) => folder.id > 0);
    const moveOptions = folders.filter((folder) => folder.id !== effectiveFrom);

    const submitMove = async () => {
        if (!movingArticle || moveTarget === null || effectiveFrom === null || moving) {
            return;
        }
        setMoving(true);
        try {
            const ok = await onMoveBookmark(movingArticle.id, effectiveFrom, moveTarget);
            if (ok) {
                setMovingArticle(null);
                setMoveFrom(null);
                setMoveTarget(null);
            }
        } finally {
            setMoving(false);
        }
    };

    const trimmedFolderName = folderName.trim();
    const folderNameValid = trimmedFolderName.length > 0 && trimmedFolderName.length <= 64;

    const submitFolder = async () => {
        if (!folderNameValid || savingFolder) {
            return;
        }
        setSavingFolder(true);
        try {
            const ok = editingFolder
                ? await onRenameFolder(editingFolder.id, trimmedFolderName)
                : await onCreateFolder(trimmedFolderName);
            if (ok) {
                setFolderModalVisible(false);
            }
        } finally {
            setSavingFolder(false);
        }
    };

    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const PAGE_SIZE = 10;
    const normalizedQuery = query.trim().toLowerCase();
    const filteredArticles = normalizedQuery
        ? articles.filter((article) =>
              [article.title, article.summary, article.category].some((text) => (text ?? "").toLowerCase().includes(normalizedQuery)),
          )
        : articles;
    const filteredReadLater = normalizedQuery
        ? readLater.filter((article) =>
              [article.title, article.summary, article.category].some((text) => (text ?? "").toLowerCase().includes(normalizedQuery)),
          )
        : readLater;
    const activeTotal = tab === "collections" ? filteredArticles.length : filteredReadLater.length;
    const pageCount = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const pageArticles = filteredArticles.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const pageReadLater = filteredReadLater.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const folderOptions = folders.map((folder) => ({
        id: folder.id,
        name: getFolderLabel(folder),
        color: "",
        count: folder.articleCount,
    }));
    const activeFolderOption = folderOptions.find((option) => option.id === activeFolder) ?? null;
    const activeFolderObject = folders.find((folder) => folder.id === activeFolder) ?? null;

    useEffect(() => {
        setPage(1);
    }, [query, tab, activeFolder]);

    const renderPagination = (total: number, current: number) => {
        const from = total === 0 ? 0 : (current - 1) * PAGE_SIZE + 1;
        const to = Math.min(total, current * PAGE_SIZE);
        return (
            <div className={bmStyles.paginationBar}>
                <span className={bmStyles.paginationInfo}>{t("paginationInfo", { from, to, total })}</span>
                <div className={bmStyles.paginationControls}>
                    <button className={pcStyles.paginationButton} disabled={current <= 1} onClick={() => setPage(1)}>
                        {t("firstPage")}
                    </button>
                    <button className={pcStyles.paginationButton} disabled={current <= 1} onClick={() => setPage(current - 1)}>
                        {t("prevPage")}
                    </button>
                    <button className={`${pcStyles.paginationButton} ${pcStyles.active}`}>{current}</button>
                    <button className={pcStyles.paginationButton} disabled={current >= pageCount} onClick={() => setPage(current + 1)}>
                        {t("nextPage")}
                    </button>
                    <button className={pcStyles.paginationButton} disabled={current >= pageCount} onClick={() => setPage(pageCount)}>
                        {t("lastPage")}
                    </button>
                </div>
            </div>
        );
    };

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
                <div className={bmStyles.headRight}>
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
                    {tab === "collections" && (
                        <div className={bmStyles.folderManage}>
                            {activeFolder > 0 && activeFolderObject && (
                                <>
                                    <button className={bmStyles.folderManageBtn} onClick={() => openRenameFolder(activeFolderObject)}>
                                        <FaPen /> {t("renameFolder")}
                                    </button>
                                    <button className={bmStyles.folderManageBtn} onClick={() => onDeleteFolder(activeFolderObject)}>
                                        <FaTrashAlt /> {t("deleteFolder")}
                                    </button>
                                </>
                            )}
                            <Button size="small" onClick={openCreateFolder}>
                                <FaPlus /> {t("newFolder")}
                            </Button>
                        </div>
                    )}
                </div>
            </div>

            {tab === "collections" && (
                <>
                    <div className={bmStyles.toolbar}>
                        <div className={bmStyles.toolbarSearch}>
                            <Input
                                value={query}
                                onChange={(value) => setQuery(value)}
                                placeholder={t("searchPlaceholder")}
                                prefix={<FaSearch />}
                                allowClear
                                size="large"
                                className={bmStyles.toolbarSearch}
                            />
                        </div>
                        <div className={bmStyles.folderFilter}>
                            <CustomSelect
                                name={t("folderFilterLabel")}
                                options={folderOptions}
                                value={activeFolderOption}
                                onChange={(option) => onFolderChange(Number(option?.id ?? 0))}
                                className={bmStyles.folderSelect}
                                hideBadge
                                disabled={foldersLoading}
                            />
                        </div>
                    </div>

                    <div className={bmStyles.list}>
                        <div className={bmStyles.tableHead}>
                            <span>{t("colArticle")}</span>
                            <span className={bmStyles.colCategory}>{t("colCategory")}</span>
                            <span className={bmStyles.colStatus}>{t("colStatus")}</span>
                            <span className={bmStyles.colData}>{t("colData")}</span>
                            <span className={bmStyles.colTime}>{t("colBookmarkedAt")}</span>
                            <span className={bmStyles.colActions}>{t("colActions")}</span>
                        </div>
                        {articlesLoading ? (
                            <div className={bmStyles.listState}>
                                <Loading size="medium" text={t("loading")} />
                            </div>
                        ) : filteredArticles.length === 0 ? (
                            renderEmpty(
                                <FaRegBookmark />,
                                normalizedQuery ? t("searchEmptyTitle") : t("emptyFolderTitle"),
                                normalizedQuery ? t("searchEmpty") : t("emptyFolder"),
                            )
                        ) : (
                            pageArticles.map((article) => (
                                <div key={article.id} className={bmStyles.tableRow}>
                                    <div className={bmStyles.tableMain}>
                                        <h3 className={bmStyles.articleTitle}>{article.title}</h3>
                                        {article.summary && <p className={bmStyles.articleSummary}>{article.summary}</p>}
                                    </div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colCategory}`}>{article.category || "-"}</div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colStatus}`}>
                                        <span className={bmStyles.statusBadge}>
                                            {activeFolder > 0 && activeFolderObject
                                                ? getFolderLabel(activeFolderObject)
                                                : t("statusSaved")}
                                        </span>
                                    </div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colData}`}>
                                        <span className={bmStyles.dataItem}>
                                            <FaRegEye /> {article.views}
                                        </span>
                                        <span className={bmStyles.dataItem}>
                                            <FaRegHeart /> {article.likes}
                                        </span>
                                    </div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colTime}`}>
                                        {formatDate(article.bookmarkedAt)}
                                    </div>
                                    <div className={bmStyles.tableActions}>
                                        <button
                                            className={bmStyles.iconAction}
                                            title={t("moveTo")}
                                            onClick={() => {
                                                setMovingArticle(article);
                                                setMoveFrom(activeFolder > 0 ? activeFolder : null);
                                                setMoveTarget(null);
                                            }}
                                        >
                                            <FaShareAlt />
                                        </button>
                                        <button
                                            className={bmStyles.iconAction}
                                            title={t("removeFromFolder")}
                                            onClick={() => onRemoveBookmark(article.id, article.title)}
                                        >
                                            <FaTrash />
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                    {!articlesLoading && filteredArticles.length > 0 && renderPagination(filteredArticles.length, currentPage)}
                </>
            )}

            {tab === "readlater" && (
                <>
                    <div className={bmStyles.toolbar}>
                        <div className={bmStyles.toolbarSearch}>
                            <Input
                                value={query}
                                onChange={(value) => setQuery(value)}
                                placeholder={t("searchPlaceholder")}
                                prefix={<FaSearch />}
                                allowClear
                                size="large"
                                className={bmStyles.toolbarSearch}
                            />
                        </div>
                    </div>
                    <div className={bmStyles.list}>
                        <div className={bmStyles.tableHead}>
                            <span>{t("colArticle")}</span>
                            <span className={bmStyles.colCategory}>{t("colCategory")}</span>
                            <span className={bmStyles.colStatus}>{t("colStatus")}</span>
                            <span className={bmStyles.colData}>{t("colData")}</span>
                            <span className={bmStyles.colTime}>{t("colAddedAt")}</span>
                            <span className={bmStyles.colActions}>{t("colActions")}</span>
                        </div>
                        {readLaterLoading ? (
                            <div className={bmStyles.listState}>
                                <Loading size="medium" text={t("loading")} />
                            </div>
                        ) : filteredReadLater.length === 0 ? (
                            renderEmpty(
                                <FaInbox />,
                                normalizedQuery ? t("searchEmptyTitle") : t("emptyReadLaterTitle"),
                                normalizedQuery ? t("searchEmpty") : t("emptyReadLater"),
                            )
                        ) : (
                            pageReadLater.map((article) => (
                                <div key={article.id} className={bmStyles.tableRow}>
                                    <div className={bmStyles.tableMain}>
                                        <h3 className={bmStyles.articleTitle}>{article.title}</h3>
                                        {article.summary && <p className={bmStyles.articleSummary}>{article.summary}</p>}
                                    </div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colCategory}`}>{article.category || "-"}</div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colStatus}`}>
                                        <span className={`${bmStyles.statusBadge} ${article.isRead ? bmStyles.statusBadgeMuted : ""}`}>
                                            {article.isRead ? t("read") : t("unread")}
                                        </span>
                                    </div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colData}`}>
                                        <span className={bmStyles.dataItem}>
                                            <FaRegEye /> {article.views}
                                        </span>
                                        <span className={bmStyles.dataItem}>
                                            <FaRegHeart /> {article.likes}
                                        </span>
                                    </div>
                                    <div className={`${bmStyles.tableCell} ${bmStyles.colTime}`}>{formatDate(article.addedAt)}</div>
                                    <div className={bmStyles.tableActions}>
                                        <button
                                            className={`${bmStyles.iconAction} ${article.isRead ? bmStyles.iconActionActive : ""}`}
                                            title={article.isRead ? t("markUnread") : t("markRead")}
                                            onClick={() => onToggleRead(article)}
                                        >
                                            <FaCheckCircle />
                                        </button>
                                        <button
                                            className={bmStyles.iconAction}
                                            title={t("remove")}
                                            onClick={() => onRemoveReadLater(article.id, article.title)}
                                        >
                                            <FaTrash />
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                    {!readLaterLoading && filteredReadLater.length > 0 && renderPagination(filteredReadLater.length, currentPage)}
                </>
            )}

            <Modal
                visible={folderModalVisible}
                title={editingFolder ? t("renameFolder") : t("newFolder")}
                onClose={() => {
                    if (!savingFolder) {
                        setFolderModalVisible(false);
                    }
                }}
                footer={
                    <>
                        <Button
                            type="button"
                            color="secondary"
                            variant="ghost"
                            onClick={() => setFolderModalVisible(false)}
                            disabled={savingFolder}
                        >
                            {t("cancel")}
                        </Button>
                        <Button
                            type="button"
                            color="primary"
                            onClick={() => void submitFolder()}
                            loading={savingFolder}
                            disabled={!folderNameValid}
                        >
                            {editingFolder ? t("save") : t("createFolder")}
                        </Button>
                    </>
                }
            >
                <div className={bmStyles.folderForm}>
                    <label className={bmStyles.folderFormLabel} htmlFor="bookmark-folder-name">
                        {t("folderNameLabel")}
                    </label>
                    <Input
                        id="bookmark-folder-name"
                        value={folderName}
                        onChange={setFolderName}
                        placeholder={t("folderNamePlaceholder")}
                        maxLength={64}
                        autoFocus
                    />
                    <p className={bmStyles.folderFormHint}>{t("folderNameHint")}</p>
                </div>
            </Modal>

            <Modal
                visible={movingArticle !== null}
                title={t("moveTitle")}
                onClose={closeMoveModal}
                footer={
                    <>
                        <Button type="button" color="secondary" variant="ghost" onClick={closeMoveModal} disabled={moving}>
                            {t("cancel")}
                        </Button>
                        <Button
                            type="button"
                            color="primary"
                            onClick={() => void submitMove()}
                            loading={moving}
                            disabled={moveTarget === null || effectiveFrom === null}
                        >
                            {t("move")}
                        </Button>
                    </>
                }
            >
                <div className={bmStyles.moveForm}>
                    {movingArticle && <p className={bmStyles.moveArticle}>{movingArticle.title}</p>}
                    {activeFolder === 0 && (
                        <>
                            <label className={bmStyles.folderFormLabel}>{t("moveFromLabel")}</label>
                            <div className={bmStyles.moveOptions} role="radiogroup">
                                {sourceOptions.length === 0 ? (
                                    <p className={bmStyles.folderFormHint}>{t("moveNoSource")}</p>
                                ) : (
                                    sourceOptions.map((folder) => (
                                        <button
                                            key={folder.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={moveFrom === folder.id}
                                            className={`${bmStyles.moveOption} ${moveFrom === folder.id ? bmStyles.moveOptionActive : ""}`}
                                            onClick={() => {
                                                setMoveFrom(folder.id);
                                                if (moveTarget === folder.id) {
                                                    setMoveTarget(null);
                                                }
                                            }}
                                        >
                                            <FaFolder className={bmStyles.moveOptionIcon} />
                                            <span className={bmStyles.moveOptionName}>{folder.name}</span>
                                            <span className={bmStyles.moveOptionCount}>{folder.articleCount}</span>
                                        </button>
                                    ))
                                )}
                            </div>
                        </>
                    )}
                    {activeFolder === 0 && effectiveFrom === null && (
                        <p className={bmStyles.folderFormHint}>{t("movePickSourceHint")}</p>
                    )}
                    {effectiveFrom !== null && (
                        <>
                            <label className={bmStyles.folderFormLabel}>{t("moveTargetLabel")}</label>
                            {moveOptions.length === 0 ? (
                                <p className={bmStyles.folderFormHint}>{t("moveNoTargets")}</p>
                            ) : (
                                <div className={bmStyles.moveOptions} role="radiogroup">
                                    {moveOptions.map((folder) => (
                                        <button
                                            key={folder.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={moveTarget === folder.id}
                                            className={`${bmStyles.moveOption} ${moveTarget === folder.id ? bmStyles.moveOptionActive : ""}`}
                                            onClick={() => setMoveTarget(folder.id)}
                                        >
                                            <FaFolder className={bmStyles.moveOptionIcon} />
                                            <span className={bmStyles.moveOptionName}>
                                                {folder.id === 0 ? t("folders.uncategorized") : folder.name}
                                            </span>
                                            {folder.id !== 0 && (
                                                <span className={bmStyles.moveOptionCount}>{folder.articleCount}</span>
                                            )}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                    <p className={bmStyles.folderFormHint}>{t("moveHint")}</p>
                </div>
            </Modal>
        </div>
    );
};

export default BookmarksView;
