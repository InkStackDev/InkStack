import http from "../infra/Http.ts";

/** 产品包 */
export interface ProductPackage {
    id: string;
    name: string;
    description: string;
    category: string;
    techStack: string[];
    version: string;
    link: string;
    users: number;
    cover: string;
    sort: number;
}

interface ProductDto {
    id?: number | string;
    name?: string;
    description?: string;
    category?: string;
    tech_stack?: string[];
    version?: string;
    link?: string;
    users?: number;
    cover?: string | null;
    sort?: number;
}

interface ProductListDto {
    list?: ProductDto[];
    total?: number;
    page?: number;
    size?: number;
    has_more?: boolean;
}

export interface ProductListResult {
    list: ProductPackage[];
    total: number;
    page: number;
    size: number;
    hasMore: boolean;
}

const toNumber = (value: unknown, fallback = 0): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const mapProduct = (dto: ProductDto): ProductPackage => ({
    id: String(dto.id ?? ""),
    name: dto.name ?? "",
    description: dto.description ?? "",
    category: dto.category ?? "",
    techStack: Array.isArray(dto.tech_stack) ? dto.tech_stack : [],
    version: dto.version ?? "",
    link: dto.link ?? "",
    users: toNumber(dto.users),
    cover: dto.cover ?? "",
    sort: toNumber(dto.sort),
});

export class ProductService {
    /** 产品包列表（后端静态配置，按 sort 升序） */
    static async getProducts(params?: { category?: string; page?: number; size?: number }): Promise<ProductListResult> {
        const response = await http.get<ProductListDto>("/products", {
            params: {
                page: params?.page ?? 1,
                size: params?.size ?? 50,
                ...(params?.category ? { category: params.category } : {}),
            },
        });
        const data = response.data;
        const list = Array.isArray(data?.list) ? data.list : [];
        return {
            list: list.map(mapProduct),
            total: toNumber(data?.total, list.length),
            page: toNumber(data?.page, 1),
            size: toNumber(data?.size, list.length),
            hasMore: Boolean(data?.has_more),
        };
    }
}

export default ProductService;
