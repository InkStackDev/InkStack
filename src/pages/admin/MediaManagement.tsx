import React, { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
    FaFilter,
    FaTrash,
    FaEdit,
    FaEye,
    FaDownload,
    FaUser,
    FaFile,
    FaFolder,
    FaCopy,
    FaCut,
    FaTimesCircle,
    FaChevronLeft,
    FaChevronRight,
    FaAngleDoubleLeft,
    FaAngleDoubleRight,
    FaTh,
    FaList,
    FaImage,
    FaVideo,
    FaFileAudio,
    FaFilePdf,
    FaFileArchive,
    FaFileWord,
    FaFileExcel,
    FaFilePowerpoint,
    FaFileCode,
    FaFileAlt,
    FaTag,
} from "react-icons/fa";
import CustomSelect from "@/components/customSelect/CustomSelect";
import Input from "@/components/input/Input";
import Loading from "@/components/loading/Loading";
import { confirm } from "@/components/confirm/Confirm";
import type { SelectOption } from "@/types";
import PageHeader from "@/components/pageHeader/PageHeader";
import styles from "./MediaManagement.module.css";
import { MediaService, type MediaFile, type MediaFolder } from "@/services/MediaService";
import { formatDateTime } from "@/utils/Utils";

type Folder = MediaFolder;

interface FilterOptions {
    search: string;
    type: string;
    folder: string;
    dateRange: string;
    tags: string;
}

const MediaManagement: React.FC = () => {
    const { t } = useTranslation("admin");
    // 状态管理
    const [mediaFiles, setMediaFiles] = useState<MediaFile[]>([]);
    const [folders, setFolders] = useState<Folder[]>([]);
    const [total, setTotal] = useState(0);
    const [totalSize, setTotalSize] = useState(0);
    const [initialLoading, setInitialLoading] = useState(true);
    const [filters, setFilters] = useState<FilterOptions>({
        search: "",
        type: "",
        folder: "",
        dateRange: "",
        tags: "",
    });
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
    const [viewMode, setViewMode] = useState<"grid" | "list">("list");
    const [showPreviewModal, setShowPreviewModal] = useState(false);
    const [previewFile, setPreviewFile] = useState<MediaFile | null>(null);

    const itemsPerPage = 5;

    const loadFolders = useCallback(async () => {
        try {
            const list = await MediaService.getFolders();
            setFolders(list);
        } catch {
            // 错误提示由 Http 拦截器统一处理
        }
    }, []);

    const loadMedia = useCallback(async () => {
        try {
            const result = await MediaService.getMediaList({
                page: currentPage,
                size: itemsPerPage,
                search: filters.search,
                type: filters.type,
                folder: filters.folder,
                tags: filters.tags,
            });
            setMediaFiles(result.list);
            setTotal(result.total);
            setTotalSize(result.totalSize);
        } catch {
            setMediaFiles([]);
            setTotal(0);
            setTotalSize(0);
        } finally {
            setInitialLoading(false);
        }
    }, [currentPage, filters.search, filters.type, filters.folder, filters.tags]);

    useEffect(() => {
        void loadFolders();
    }, [loadFolders]);

    // 搜索输入做 300ms 防抖，避免每敲一个字都请求
    useEffect(() => {
        const timer = window.setTimeout(
            () => {
                void loadMedia();
            },
            filters.search ? 300 : 0,
        );
        return () => window.clearTimeout(timer);
    }, [loadMedia, filters.search]);

    // 分页计算
    const totalPages = Math.max(1, Math.ceil(total / itemsPerPage));

    // 筛选选项数据
    const typeOptions: SelectOption[] = [
        { id: "", name: t("media.type.all"), color: "#6c757d" },
        { id: "image", name: t("media.type.image"), color: "#007bff" },
        { id: "video", name: t("media.type.video"), color: "#dc3545" },
        { id: "audio", name: t("media.type.audio"), color: "#28a745" },
        { id: "document", name: t("media.type.document"), color: "#17a2b8" },
        { id: "archive", name: t("media.type.archive"), color: "#6c757d" },
        { id: "other", name: t("media.type.other"), color: "#6c757d" },
    ];

    const folderOptions: SelectOption[] = [
        { id: "", name: t("media.folder.all"), color: "#6c757d" },
        ...folders.map((folder) => ({
            id: folder.path,
            name: `${folder.name} (${t("media.folder.fileCountShort", { value: folder.fileCount })})`,
            color: "#007bff",
        })),
    ];

    // 处理选择变化
    const handleSelectChange = (field: keyof FilterOptions) => {
        return (selectedOption: SelectOption | null) => {
            setFilters((prev) => ({
                ...prev,
                [field]: selectedOption?.id || "",
            }));
            setCurrentPage(1);
        };
    };

    // 处理搜索变化
    const handleFilterChange = (field: keyof FilterOptions, value: string) => {
        setFilters((prev) => ({
            ...prev,
            [field]: value,
        }));
        setCurrentPage(1);
    };

    // 清除筛选
    const clearFilters = () => {
        setFilters({
            search: "",
            type: "",
            folder: "",
            dateRange: "",
            tags: "",
        });
        setCurrentPage(1);
    };

    // 文件选择
    const handleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedFiles(mediaFiles.map((file) => file.id));
        } else {
            setSelectedFiles([]);
        }
    };

    const handleSelectFile = (fileId: string, checked: boolean) => {
        if (checked) {
            setSelectedFiles((prev) => [...prev, fileId]);
        } else {
            setSelectedFiles((prev) => prev.filter((id) => id !== fileId));
        }
    };

    // 删除文件
    const deleteFiles = async (fileIds: string[]) => {
        await confirm({
            title: t("media.confirmDelete.title"),
            content: t("media.confirmDelete.content", { value: fileIds.length }),
            confirmText: t("media.confirmDelete.confirm"),
            cancelText: t("media.confirmDelete.cancel"),
            onConfirm: async () => {
                try {
                    if (fileIds.length === 1) {
                        await MediaService.deleteMedia(fileIds[0]);
                    } else {
                        await MediaService.deleteMediaBatch(fileIds);
                    }
                    setSelectedFiles([]);
                    if (mediaFiles.length === fileIds.length && currentPage > 1) {
                        setCurrentPage((page) => page - 1);
                    } else {
                        await loadMedia();
                        await loadFolders();
                    }
                } catch {
                    // 错误提示由 Http 拦截器统一处理
                }
            },
        });
    };

    // 预览文件
    const handlePreviewFile = (file: MediaFile) => {
        setPreviewFile(file);
        setShowPreviewModal(true);
    };

    // 下载文件
    const downloadFile = (file: MediaFile) => {
        // 模拟下载
        const link = document.createElement("a");
        link.href = file.url;
        link.download = file.originalName;
        link.click();

        // 更新下载计数
        setMediaFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, downloads: f.downloads + 1 } : f)));
    };

    // 格式化文件大小
    const formatFileSize = (bytes: number) => {
        const sizes = ["B", "KB", "MB", "GB"];
        if (bytes === 0) {
            return "0 B";
        }
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return Math.round((bytes / Math.pow(1024, i)) * 100) / 100 + " " + sizes[i];
    };

    // 格式化时长
    const formatDuration = (seconds?: number) => {
        if (!seconds) {
            return "-";
        }
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;

        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
        }
        return `${minutes}:${secs.toString().padStart(2, "0")}`;
    };

    // 获取文件图标
    const getFileIcon = (type: string, mimeType?: string) => {
        switch (type) {
            case "image":
                return <FaImage />;
            case "video":
                return <FaVideo />;
            case "audio":
                return <FaFileAudio />;
            case "document":
                if (mimeType?.includes("pdf")) {
                    return <FaFilePdf />;
                }
                if (mimeType?.includes("word") || mimeType?.includes("document")) {
                    return <FaFileWord />;
                }
                if (mimeType?.includes("excel") || mimeType?.includes("spreadsheet")) {
                    return <FaFileExcel />;
                }
                if (mimeType?.includes("powerpoint") || mimeType?.includes("presentation")) {
                    return <FaFilePowerpoint />;
                }
                if (mimeType?.includes("javascript") || mimeType?.includes("code")) {
                    return <FaFileCode />;
                }
                return <FaFileAlt />;
            case "archive":
                return <FaFileArchive />;
            default:
                return <FaFile />;
        }
    };

    // 生成页码数组
    const getPageNumbers = () => {
        const pages: (number | string)[] = [];
        const maxVisiblePages = 5;

        if (totalPages <= maxVisiblePages) {
            for (let i = 1; i <= totalPages; i++) {
                pages.push(i);
            }
        } else {
            const start = Math.max(1, currentPage - 2);
            const end = Math.min(totalPages, start + maxVisiblePages - 1);

            if (start > 1) {
                pages.push(1);
                if (start > 2) {
                    pages.push("...");
                }
            }

            for (let i = start; i <= end; i++) {
                pages.push(i);
            }

            if (end < totalPages) {
                if (end < totalPages - 1) {
                    pages.push("...");
                }
                pages.push(totalPages);
            }
        }

        return pages;
    };

    if (initialLoading) {
        return (
            <div className={styles.mediaManagement}>
                <Loading size="large" />
            </div>
        );
    }

    return (
        <div className={styles.mediaManagement}>
            <PageHeader title={t("media.title")} description={t("media.description")} />

            {/* 文件夹导航 */}
            <div className={styles.folderNavigation}>
                <div className={styles.breadcrumb}>
                    <FaFolder />
                    <span className={styles.currentPath}>/</span>
                </div>
                <div className={styles.folderGrid}>
                    {folders.map((folder) => (
                        <div key={folder.id} className={styles.folderCard}>
                            <div className={styles.folderIcon}>
                                <FaFolder />
                            </div>
                            <div className={styles.folderInfo}>
                                <div className={styles.folderName}>{folder.name}</div>
                                <div className={styles.folderMeta}>
                                    <span>{t("media.folder.fileCount", { value: folder.fileCount })}</span>
                                    <span>{formatFileSize(folder.size)}</span>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* 筛选区域 */}
            <div className={styles.filterSection}>
                <div className={styles.filterHeader}>
                    <h3 className={styles.filterTitle}>
                        <FaFilter />
                        {t("media.filter.title")}
                    </h3>
                    <div className={styles.filterActions}>
                        <div className={styles.viewToggle}>
                            <button
                                className={`${styles.viewButton} ${viewMode === "grid" ? styles.active : ""}`}
                                onClick={() => setViewMode("grid")}
                                title={t("media.filter.gridView")}
                            >
                                <FaTh />
                            </button>
                            <button
                                className={`${styles.viewButton} ${viewMode === "list" ? styles.active : ""}`}
                                onClick={() => setViewMode("list")}
                                title={t("media.filter.listView")}
                            >
                                <FaList />
                            </button>
                        </div>
                        <button className={`${styles.btn} ${styles.btnOutline} ${styles.btnSm}`} onClick={clearFilters}>
                            {t("media.filter.clear")}
                        </button>
                    </div>
                </div>
                <div className={styles.filterForm}>
                    <div className={styles.filterGroup}>
                        <label className={styles.filterLabel}>{t("media.filter.searchLabel")}</label>
                        <Input
                            placeholder={t("media.filter.searchPlaceholder")}
                            value={filters.search}
                            onChange={(value) => handleFilterChange("search", value)}
                            allowClear={true}
                            size="large"
                            style={{ minHeight: "46px", height: "50px" }}
                        />
                    </div>
                    <div className={styles.filterGroup}>
                        <label className={styles.filterLabel}>{t("media.filter.typeLabel")}</label>
                        <CustomSelect
                            name={t("media.filter.typeName")}
                            options={typeOptions}
                            value={typeOptions.find((option) => option.id === filters.type) || null}
                            onChange={handleSelectChange("type")}
                            placeholder={t("media.filter.typePlaceholder")}
                            className="adminCustomSelect"
                            hideBadge={true}
                        />
                    </div>
                    <div className={styles.filterGroup}>
                        <label className={styles.filterLabel}>{t("media.filter.folderLabel")}</label>
                        <CustomSelect
                            name={t("media.filter.folderName")}
                            options={folderOptions}
                            value={folderOptions.find((option) => option.id === filters.folder) || null}
                            onChange={handleSelectChange("folder")}
                            placeholder={t("media.filter.folderPlaceholder")}
                            className="adminCustomSelect"
                            hideBadge={true}
                        />
                    </div>
                </div>
            </div>

            {/* 批量操作栏 */}
            {selectedFiles.length > 0 && (
                <div className={styles.batchActions}>
                    <div className={styles.batchInfo}>{t("media.batch.selected", { value: selectedFiles.length })}</div>
                    <div className={styles.batchButtons}>
                        <button className={`${styles.btn} ${styles.btnOutline} ${styles.btnSm}`}>
                            <FaCopy />
                            {t("media.batch.copy")}
                        </button>
                        <button className={`${styles.btn} ${styles.btnOutline} ${styles.btnSm}`}>
                            <FaCut />
                            {t("media.batch.cut")}
                        </button>
                        <button className={`${styles.btn} ${styles.btnOutline} ${styles.btnSm}`}>
                            <FaFolder />
                            {t("media.batch.move")}
                        </button>
                        <button
                            className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                            onClick={() => deleteFiles(selectedFiles)}
                        >
                            <FaTrash />
                            {t("media.batch.delete")}
                        </button>
                    </div>
                </div>
            )}

            {/* 文件统计 */}
            <div className={styles.statsBar}>
                <div className={styles.statItem}>
                    <span className={styles.statLabel}>{t("media.stats.totalFiles")}</span>
                    <span className={styles.statValue}>{total}</span>
                </div>
                <div className={styles.statItem}>
                    <span className={styles.statLabel}>{t("media.stats.totalSize")}</span>
                    <span className={styles.statValue}>{formatFileSize(totalSize)}</span>
                </div>
            </div>

            {/* 文件列表/网格 */}
            <div className={styles.filesContainer}>
                {viewMode === "grid" ? (
                    <div className={styles.filesGrid}>
                        {mediaFiles.length > 0 ? (
                            mediaFiles.map((file) => (
                                <div key={file.id} className={styles.fileCard}>
                                    <div className={styles.fileCheckbox}>
                                        <input
                                            type="checkbox"
                                            checked={selectedFiles.includes(file.id)}
                                            onChange={(e) => handleSelectFile(file.id, e.target.checked)}
                                        />
                                    </div>
                                    <div className={styles.filePreview}>
                                        {file.type === "image" && file.thumbnailUrl ? (
                                            <img src={file.thumbnailUrl} alt={file.alt || file.name} loading="lazy" decoding="async" />
                                        ) : (
                                            <div className={styles.fileIcon}>{getFileIcon(file.type, file.mimeType)}</div>
                                        )}
                                    </div>
                                    <div className={styles.fileInfo}>
                                        <div className={styles.fileName} title={file.originalName}>
                                            {file.name}
                                        </div>
                                        <div className={styles.fileMeta}>
                                            <span>{formatFileSize(file.size)}</span>
                                            {file.dimensions && (
                                                <span>
                                                    {file.dimensions.width}×{file.dimensions.height}
                                                </span>
                                            )}
                                            {file.duration && <span>{formatDuration(file.duration)}</span>}
                                        </div>
                                        <div className={styles.fileAuthor}>
                                            <FaUser />
                                            {file.author?.name || "-"}
                                        </div>
                                        <div className={styles.fileTags}>
                                            {file.tags.slice(0, 2).map((tag) => (
                                                <span key={tag} className={styles.tag}>
                                                    <FaTag />
                                                    {tag}
                                                </span>
                                            ))}
                                            {file.tags.length > 2 && <span className={styles.moreTags}>+{file.tags.length - 2}</span>}
                                        </div>
                                    </div>
                                    <div className={styles.fileActions}>
                                        <button
                                            className={`${styles.actionButton} ${styles.preview}`}
                                            title={t("media.actions.preview")}
                                            onClick={() => handlePreviewFile(file)}
                                        >
                                            <FaEye />
                                        </button>
                                        <button
                                            className={`${styles.actionButton} ${styles.download}`}
                                            title={t("media.actions.download")}
                                            onClick={() => downloadFile(file)}
                                        >
                                            <FaDownload />
                                        </button>
                                        <button className={`${styles.actionButton} ${styles.edit}`} title={t("media.actions.edit")}>
                                            <FaEdit />
                                        </button>
                                        <button
                                            className={`${styles.actionButton} ${styles.delete}`}
                                            title={t("media.actions.delete")}
                                            onClick={() => deleteFiles([file.id])}
                                        >
                                            <FaTrash />
                                        </button>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div
                                style={{
                                    gridColumn: "1 / -1",
                                    textAlign: "center",
                                    padding: "40px",
                                    color: "var(--text-secondary)",
                                }}
                            >
                                {t("media.empty")}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className={styles.filesList}>
                        <div className={styles.listHeader}>
                            <div className={styles.listCheckbox}>
                                <input
                                    type="checkbox"
                                    checked={selectedFiles.length === mediaFiles.length && mediaFiles.length > 0}
                                    onChange={(e) => handleSelectAll(e.target.checked)}
                                />
                            </div>
                            <div className={styles.listName}>{t("media.table.name")}</div>
                            <div className={styles.listType}>{t("media.table.type")}</div>
                            <div className={styles.listSize}>{t("media.table.size")}</div>
                            <div className={styles.listAuthor}>{t("media.table.author")}</div>
                            <div className={styles.listDate}>{t("media.table.createdAt")}</div>
                            <div className={styles.listDownloads}>{t("media.table.downloads")}</div>
                            <div className={styles.listActions}>{t("media.table.actions")}</div>
                        </div>
                        {mediaFiles.length > 0 ? (
                            mediaFiles.map((file) => (
                                <div key={file.id} className={styles.listItem}>
                                    <div className={styles.listCheckbox}>
                                        <input
                                            type="checkbox"
                                            checked={selectedFiles.includes(file.id)}
                                            onChange={(e) => handleSelectFile(file.id, e.target.checked)}
                                        />
                                    </div>
                                    <div className={styles.listName}>
                                        <div className={styles.listFileIcon}>{getFileIcon(file.type, file.mimeType)}</div>
                                        <div className={styles.listFileName}>
                                            <div className={styles.nameText}>{file.name}</div>
                                            <div className={styles.originalName}>{file.originalName}</div>
                                        </div>
                                    </div>
                                    <div className={styles.listType}>
                                        <span className={styles.typeBadge}>{file.type}</span>
                                    </div>
                                    <div className={styles.listSize}>{formatFileSize(file.size)}</div>
                                    <div className={styles.listAuthor}>
                                        <span>{file.author?.name || "-"}</span>
                                    </div>
                                    <div className={styles.listDate}>
                                        <span>{formatDateTime(file.createdAt)}</span>
                                    </div>
                                    <div className={styles.listDownloads}>
                                        <span>{file.downloads}</span>
                                    </div>
                                    <div className={styles.listActions}>
                                        <button
                                            className={`${styles.actionButton} ${styles.small}`}
                                            title={t("media.actions.preview")}
                                            onClick={() => handlePreviewFile(file)}
                                        >
                                            <FaEye />
                                        </button>
                                        <button
                                            className={`${styles.actionButton} ${styles.small}`}
                                            title={t("media.actions.download")}
                                            onClick={() => downloadFile(file)}
                                        >
                                            <FaDownload />
                                        </button>
                                        <button
                                            className={`${styles.actionButton} ${styles.small}`}
                                            title={t("media.actions.delete")}
                                            onClick={() => deleteFiles([file.id])}
                                        >
                                            <FaTrash />
                                        </button>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <div
                                style={{
                                    textAlign: "center",
                                    padding: "40px",
                                    color: "var(--text-secondary)",
                                }}
                            >
                                {t("media.empty")}
                            </div>
                        )}
                    </div>
                )}

                {/* 分页 */}
                <div className={styles.paginationContainer}>
                    <div className={styles.paginationInfo}>
                        {t("media.pagination.info", {
                            start: total > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0,
                            end: Math.min(currentPage * itemsPerPage, total),
                            total,
                        })}
                    </div>
                    <div className={styles.paginationControls}>
                        <button className={styles.paginationButton} onClick={() => setCurrentPage(1)} disabled={currentPage === 1}>
                            <FaAngleDoubleLeft />
                        </button>
                        <button
                            className={styles.paginationButton}
                            onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                            disabled={currentPage === 1}
                        >
                            <FaChevronLeft />
                        </button>

                        {getPageNumbers().map((page, index) => (
                            <React.Fragment key={index}>
                                {page === "..." ? (
                                    <span className={styles.paginationEllipsis}>...</span>
                                ) : (
                                    <button
                                        className={`${styles.paginationButton} ${currentPage === page ? styles.active : ""}`}
                                        onClick={() => setCurrentPage(page as number)}
                                        disabled={total === 0}
                                    >
                                        {page}
                                    </button>
                                )}
                            </React.Fragment>
                        ))}

                        <button
                            className={styles.paginationButton}
                            onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                            disabled={currentPage === totalPages}
                        >
                            <FaChevronRight />
                        </button>
                        <button
                            className={styles.paginationButton}
                            onClick={() => setCurrentPage(totalPages)}
                            disabled={currentPage === totalPages}
                        >
                            <FaAngleDoubleRight />
                        </button>
                    </div>
                </div>
            </div>

            {/* 预览模态框 */}
            {showPreviewModal && previewFile && (
                <div className={styles.previewModal} onClick={() => setShowPreviewModal(false)}>
                    <div className={styles.previewContent} onClick={(e) => e.stopPropagation()}>
                        <div className={styles.previewHeader}>
                            <h3>{previewFile.name}</h3>
                            <button className={styles.closeButton} onClick={() => setShowPreviewModal(false)}>
                                <FaTimesCircle />
                            </button>
                        </div>
                        <div className={styles.previewBody}>
                            {previewFile.type === "image" ? (
                                <img src={previewFile.url} alt={previewFile.alt || previewFile.name} />
                            ) : previewFile.type === "video" ? (
                                <video controls src={previewFile.url} />
                            ) : previewFile.type === "audio" ? (
                                <audio controls src={previewFile.url} />
                            ) : (
                                <div className={styles.filePreviewPlaceholder}>
                                    {getFileIcon(previewFile.type, previewFile.mimeType)}
                                    <p>{t("media.preview.unsupported")}</p>
                                </div>
                            )}
                        </div>
                        <div className={styles.previewFooter}>
                            <div className={styles.previewInfo}>
                                <span>
                                    {t("media.preview.size")}
                                    {formatFileSize(previewFile.size)}
                                </span>
                                {previewFile.dimensions && (
                                    <span>
                                        {t("media.preview.dimensions")}
                                        {previewFile.dimensions.width}×{previewFile.dimensions.height}
                                    </span>
                                )}
                                {previewFile.duration && (
                                    <span>
                                        {t("media.preview.duration")}
                                        {formatDuration(previewFile.duration)}
                                    </span>
                                )}
                                <span>
                                    {t("media.preview.author")}
                                    {previewFile.author?.name || "-"}
                                </span>
                            </div>
                            <div className={styles.previewActions}>
                                <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => downloadFile(previewFile)}>
                                    <FaDownload />
                                    {t("media.preview.download")}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default MediaManagement;
