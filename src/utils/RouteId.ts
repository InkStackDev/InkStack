/**
 * 解析路由或查询参数中的数字 ID。
 * 空值、非纯数字、0 和超出安全整数范围的值都返回 null。
 */
export function parseRouteId(value: string | null | undefined): number | null {
    if (!value || !/^\d+$/.test(value)) {
        return null;
    }

    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
