import http from "../infra/Http.ts";

/**
 * 收藏 / 稍后读服务。
 * 后端响应统一 snake_case，本层转换为 camelCase。
 */

/** 分页响应 */
export interface PageResult<T> {
    list: T[];
    total: number;
    page: number;
    size: number;
    hasMore: boolean;
}

/** 收藏夹 */
export interface BookmarkFolder {
    id: number;
    name: string;
    articleCount: number;
    isDefault: boolean;
}

/** 收藏文章 */
export interface BookmarkedArticle {
    id: string;
    title: string;
    summary: string;
    author: string;
    category: string;
    tags: string[];
    cover: string;
    /** 发布时间（秒级时间戳） */
    date: number;
    views: number;
    likes: number;
    /** 收藏时间（秒级时间戳） */
    bookmarkedAt: number;
}

/** 稍后读文章 */
export interface ReadLaterArticle extends BookmarkedArticle {
    /** 加入稍后读时间（秒级时间戳） */
    addedAt: number;
    isRead: boolean;
}

interface ArticleDto {
    id?: number | string;
    article_id?: number | string;
    title?: string;
    summary?: string;
    author?: string | { name?: string };
    category?: string;
    tags?: Array<string | { name?: string }>;
    cover?: string | null;
    date?: number;
    views?: number;
    likes?: number;
    praise?: number;
    bookmarked_at?: number;
    added_at?: number;
    is_read?: boolean;
}

interface FolderDto {
    id?: number | string;
    name?: string;
    article_count?: number;
    is_default?: boolean;
}

interface PageDto<T> {
    list?: T[];
    total?: number;
    page?: number;
    size?: number;
    has_more?: boolean;
}

const toNumber = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeFolderName = (folder: FolderDto): string => {
    const name = typeof folder.name === "string" ? folder.name : "";
    return name;
};

/**
 * 收藏接口返回的标题/摘要来自文章 Markdown 原文，可能带有标题标记、
 * 引用符号，或后端按字节截断产生的替换字符（U+FFFD），展示前统一清洗。
 */
const cleanText = (value: string): string =>
    value
        .replace(/\uFFFD+/g, "")
        .replace(/^#{1,6}\s*/, "")
        .replace(/\s+>\s+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

const mapArticle = (dto: ArticleDto): BookmarkedArticle => {
    const author = typeof dto.author === "string" ? dto.author : (dto.author?.name ?? "");
    const tags = Array.isArray(dto.tags)
        ? dto.tags.map((tag) => (typeof tag === "string" ? tag : (tag?.name ?? ""))).filter(Boolean)
        : [];
    return {
        id: String(dto.article_id ?? dto.id ?? ""),
        title: cleanText(dto.title ?? ""),
        summary: cleanText(dto.summary ?? ""),
        author,
        category: dto.category ?? "",
        tags,
        cover: dto.cover ?? "",
        date: toNumber(dto.date),
        views: toNumber(dto.views),
        likes: toNumber(dto.likes ?? dto.praise),
        bookmarkedAt: toNumber(dto.bookmarked_at),
    };
};

const mapReadLater = (dto: ArticleDto): ReadLaterArticle => ({
    ...mapArticle(dto),
    addedAt: toNumber(dto.added_at),
    isRead: Boolean(dto.is_read),
});

const mapPage = <TDto, TItem>(data: PageDto<TDto> | undefined, mapper: (dto: TDto) => TItem): PageResult<TItem> => {
    const list = Array.isArray(data?.list) ? data.list : [];
    return {
        list: list.map(mapper),
        total: toNumber(data?.total, list.length),
        page: toNumber(data?.page, 1),
        size: toNumber(data?.size, list.length),
        hasMore: Boolean(data?.has_more),
    };
};

const mapFolder = (folder: FolderDto | undefined): BookmarkFolder => ({
    id: toNumber(folder?.id),
    name: normalizeFolderName(folder ?? {}),
    articleCount: toNumber(folder?.article_count),
    isDefault: Boolean(folder?.is_default),
});

const normalizeFolderList = (data: FolderDto[] | { list?: FolderDto[] } | undefined): BookmarkFolder[] => {
    const list = Array.isArray(data) ? data : (data?.list ?? []);
    return list.map((folder) => mapFolder(folder));
};

export class BookmarkService {
    /** 收藏夹列表（包含 id=0 的「全部收藏」虚拟夹） */
    static async getFolders(): Promise<BookmarkFolder[]> {
        const response = await http.get<FolderDto[] | { list?: FolderDto[] }>("/users/me/bookmark-folders");
        return normalizeFolderList(response.data);
    }

    /** 创建收藏夹 */
    static async createFolder(name: string): Promise<BookmarkFolder> {
        const response = await http.post<FolderDto>("/users/me/bookmark-folders", { name });
        return mapFolder(response.data);
    }

    /** 重命名收藏夹 */
    static async renameFolder(folderId: number, name: string): Promise<BookmarkFolder> {
        const response = await http.patch<FolderDto>(`/users/me/bookmark-folders/${folderId}`, { name });
        return mapFolder(response.data);
    }

    /** 删除收藏夹；夹内收藏会移动到未归类（folder_id=0） */
    static async deleteFolder(folderId: number): Promise<{ deleted: number; movedBookmarks: number }> {
        const response = await http.delete<{ deleted?: number; moved_bookmarks?: number }>(`/users/me/bookmark-folders/${folderId}`);
        return {
            deleted: toNumber(response.data?.deleted),
            movedBookmarks: toNumber(response.data?.moved_bookmarks),
        };
    }

    /** 收藏夹内文章（folderId 为 0 表示全部收藏） */
    static async getBookmarks(folderId: number, page = 1, size = 100): Promise<PageResult<BookmarkedArticle>> {
        const response = await http.get<PageDto<ArticleDto>>("/users/me/bookmarks", {
            params: { folder_id: folderId, page, size },
        });
        return mapPage(response.data, mapArticle);
    }

    /** 收藏文章 */
    static async addBookmark(articleId: string | number, folderId?: number): Promise<void> {
        await http.post("/users/me/bookmarks", {
            article_id: articleId,
            ...(folderId ? { folder_id: folderId } : {}),
        });
    }

    /** 把文章从一个收藏夹转移到另一个（0 表示未归类） */
    static async moveBookmark(articleId: string | number, fromFolderId: number, toFolderId: number): Promise<number> {
        const response = await http.patch<{ moved?: number }>(`/users/me/bookmarks/${articleId}`, {
            from_folder_id: fromFolderId,
            to_folder_id: toFolderId,
        });
        return toNumber(response.data?.moved);
    }

    /** 移除收藏；不传 folderId 时从所有收藏夹移除 */
    static async removeBookmark(articleId: string | number, folderId?: number): Promise<void> {
        await http.delete(`/users/me/bookmarks/${articleId}`, {
            params: folderId ? { folder_id: folderId } : undefined,
        });
    }

    /** 稍后读列表 */
    static async getReadLater(page = 1, size = 50): Promise<PageResult<ReadLaterArticle>> {
        const response = await http.get<PageDto<ArticleDto>>("/users/me/read-later", {
            params: { page, size },
        });
        return mapPage(response.data, mapReadLater);
    }

    /** 加入稍后读 */
    static async addReadLater(articleId: string | number): Promise<void> {
        await http.post("/users/me/read-later", { article_id: articleId });
    }

    /** 标记稍后读已读 / 未读 */
    static async setReadLaterRead(articleId: string | number, isRead: boolean): Promise<void> {
        await http.patch(`/users/me/read-later/${articleId}`, { is_read: isRead });
    }

    /** 移除稍后读 */
    static async removeReadLater(articleId: string | number): Promise<void> {
        await http.delete(`/users/me/read-later/${articleId}`);
    }
}

export default BookmarkService;
