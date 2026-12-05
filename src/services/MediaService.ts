import http from "../infra/Http.ts";

export type MediaType = "image" | "video" | "audio" | "document" | "archive" | "other";

export interface MediaFolder {
    id: string;
    name: string;
    parentId: string | null;
    path: string;
    fileCount: number;
    /** 字节 */
    size: number;
    createdAt: number;
    updatedAt: number | null;
}

export interface MediaFile {
    id: string;
    name: string;
    originalName: string;
    type: MediaType;
    mimeType: string;
    size: number;
    url: string;
    thumbnailUrl: string | null;
    dimensions: { width: number; height: number } | null;
    /** 音视频时长（秒） */
    duration: number | null;
    author: { id: string; name: string } | null;
    folder: string;
    tags: string[];
    alt: string;
    description: string;
    createdAt: number;
    updatedAt: number | null;
    downloads: number;
    isPublic: boolean;
}

export interface MediaListParams {
    page?: number;
    size?: number;
    search?: string;
    type?: string;
    folder?: string;
    tags?: string;
}

export interface MediaListResult {
    list: MediaFile[];
    total: number;
    /** 当前筛选条件下所有文件体积之和（字节） */
    totalSize: number;
    page: number;
    size: number;
    hasMore: boolean;
}

interface FolderDto {
    id?: number | string;
    name?: string;
    parent_id?: number | string | null;
    path?: string;
    file_count?: number;
    size?: number;
    created_at?: number;
    updated_at?: number | null;
}

interface MediaDto {
    id?: number | string;
    name?: string;
    original_name?: string;
    type?: string;
    mime_type?: string;
    size?: number;
    url?: string;
    thumbnail_url?: string | null;
    dimensions?: { width?: number; height?: number } | null;
    duration?: number | null;
    author?: { id?: number | string; name?: string } | null;
    folder?: string;
    tags?: string[];
    alt?: string | null;
    description?: string | null;
    created_at?: number;
    updated_at?: number | null;
    downloads?: number;
    is_public?: boolean;
}

interface MediaListDto {
    list?: MediaDto[];
    total?: number;
    total_size?: number;
    page?: number;
    size?: number;
    has_more?: boolean;
}

const MEDIA_TYPES: MediaType[] = ["image", "video", "audio", "document", "archive", "other"];

const toNumber = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeType = (value?: string): MediaType => {
    return MEDIA_TYPES.includes(value as MediaType) ? (value as MediaType) : "other";
};

const mapFolder = (dto: FolderDto): MediaFolder => ({
    id: String(dto.id ?? ""),
    name: dto.name ?? "",
    parentId: dto.parent_id === null || dto.parent_id === undefined ? null : String(dto.parent_id),
    path: dto.path ?? "",
    fileCount: toNumber(dto.file_count),
    size: toNumber(dto.size),
    createdAt: toNumber(dto.created_at),
    updatedAt: dto.updated_at === null || dto.updated_at === undefined ? null : toNumber(dto.updated_at),
});

const mapMedia = (dto: MediaDto): MediaFile => ({
    id: String(dto.id ?? ""),
    name: dto.name ?? "",
    originalName: dto.original_name ?? dto.name ?? "",
    type: normalizeType(dto.type),
    mimeType: dto.mime_type ?? "",
    size: toNumber(dto.size),
    url: dto.url ?? "",
    thumbnailUrl: dto.thumbnail_url ?? null,
    dimensions:
        dto.dimensions && dto.dimensions.width !== undefined && dto.dimensions.height !== undefined
            ? { width: toNumber(dto.dimensions.width), height: toNumber(dto.dimensions.height) }
            : null,
    duration: dto.duration === null || dto.duration === undefined ? null : toNumber(dto.duration),
    author: dto.author && dto.author.name ? { id: String(dto.author.id ?? ""), name: dto.author.name } : null,
    folder: dto.folder ?? "",
    tags: Array.isArray(dto.tags) ? dto.tags : [],
    alt: dto.alt ?? "",
    description: dto.description ?? "",
    createdAt: toNumber(dto.created_at),
    updatedAt: dto.updated_at === null || dto.updated_at === undefined ? null : toNumber(dto.updated_at),
    downloads: toNumber(dto.downloads),
    isPublic: Boolean(dto.is_public),
});

export class MediaService {
    /** 文件夹列表（含文件数与体积统计） */
    static async getFolders(): Promise<MediaFolder[]> {
        const response = await http.get<FolderDto[] | { list?: FolderDto[] }>("/admin/media/folders");
        const data = response.data;
        const list = Array.isArray(data) ? data : (data?.list ?? []);
        return list.map(mapFolder);
    }

    /** 媒体文件分页列表 */
    static async getMediaList(params: MediaListParams): Promise<MediaListResult> {
        const response = await http.get<MediaListDto>("/admin/media", {
            params: {
                page: params.page ?? 1,
                size: params.size ?? 5,
                ...(params.search ? { search: params.search } : {}),
                ...(params.type ? { type: params.type } : {}),
                ...(params.folder ? { folder: params.folder } : {}),
                ...(params.tags ? { tags: params.tags } : {}),
            },
        });
        const data = response.data;
        const list = Array.isArray(data?.list) ? data.list : [];
        return {
            list: list.map(mapMedia),
            total: toNumber(data?.total, list.length),
            totalSize: toNumber(data?.total_size),
            page: toNumber(data?.page, 1),
            size: toNumber(data?.size, list.length),
            hasMore: Boolean(data?.has_more),
        };
    }

    /** 删除单个媒体文件 */
    static async deleteMedia(id: string): Promise<void> {
        await http.delete(`/admin/media/${id}`);
    }

    /** 批量删除媒体文件（单次上限 100） */
    static async deleteMediaBatch(ids: string[]): Promise<void> {
        await http.delete("/admin/media", { params: { ids: ids.join(",") } });
    }

    /** 更新媒体元信息 */
    static async updateMedia(
        id: string,
        payload: { alt?: string; description?: string; tags?: string[]; is_public?: boolean },
    ): Promise<void> {
        await http.patch(`/admin/media/${id}`, payload);
    }
}

export default MediaService;
