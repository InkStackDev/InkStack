# 收藏 / 稍后读、媒体库、产品包、邮件订阅接口接入

前端已完成从 mock 到真实接口的切换。本文记录**实际联调契约**与对应前端代码，供后续维护参考。

## 通用约定

- Base `/api/v1`，Cookie Session
- 响应包裹：`{ "errno": 0, "msg": "ok", "used": 1.2, "data": ... }`
- 登录失效 `1101`；管理端无权限 `1102`
- 分页入参 `page`（从 1）/ `size`（1–100）；返回 `{ list, total, page, size, has_more }`
- 时间字段均为秒级 int64；前端用 `src/utils/Utils.ts` 的 `formatDateTime` 格式化
- `snake_case → camelCase` 只在 `src/services/` 内做，页面层使用 camelCase

## 1. 收藏 / 稍后读

前端：`src/pages/blog/BookmarksTab.tsx`，服务：`src/services/BookmarkService.ts`

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/users/me/bookmark-folders` | 收藏夹列表；`id=0` 为虚拟「全部收藏」，`name=""`，`is_default=true` |
| GET | `/users/me/bookmarks?folder_id=&page=&size=` | 收藏文章分页；`folder_id=0` 查全部 |
| POST | `/users/me/bookmarks` | body `{ article_id, folder_id? }` |
| DELETE | `/users/me/bookmarks/{article_id}` | 不传 `folder_id` 从所有收藏夹移除，传 `folder_id>0` 只移除该夹 |
| GET | `/users/me/read-later?page=&size=` | 稍后读分页 |
| POST | `/users/me/read-later` | body `{ article_id }` |
| PATCH | `/users/me/read-later/{article_id}` | body `{ is_read }` |
| DELETE | `/users/me/read-later/{article_id}` | 移除稍后读 |

文章字段映射：

- `id` / `article_id` 即文章 id，前端统一转字符串
- `likes` 对应文章 `praise`（兼容返回 `praise` 的旧数据）
- `category` 为首个分类名，`tags` 为标签名数组
- `cover` 当前恒为 `""`
- 「全部收藏」文案由前端 i18n `blog:folders.all` 兜底，其余收藏夹直接展示后端 `name`

## 2. 媒体库（管理后台）

前端：`src/pages/admin/MediaManagement.tsx`，服务：`src/services/MediaService.ts`

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/admin/media/folders` | `{ id, name, path, parent_id, file_count, size, created_at, updated_at }` |
| GET | `/admin/media` | 参数 `search/type/folder/tags/page/size`；`type` 为 `image/video/audio/document/archive/other`；响应含 `total_size`（当前筛选结果总体积，字节） |
| DELETE | `/admin/media/{media_id}` | 删除单个 |
| DELETE | `/admin/media?ids=1,2,3` | 批量删除，逗号分隔，单次上限 100，超限 `15006` |
| PATCH | `/admin/media/{media_id}` | 可选更新 `alt/description/tags/is_public` |

- `dimensions`、`duration`、`author`、`updated_at` 无值为 `null`
- `folder` 为文件夹路径
- 列表分页、筛选、搜索均由服务端完成；搜索输入前端做 300ms 防抖

## 3. 产品包

前端：`src/pages/product/ProductList.tsx`，服务：`src/services/ProductService.ts`

`GET /products?category=&page=&size=`

- 后端读取静态配置 `config/products.conf`（JSON），不落库
- `category` 为空返回全部，按 `sort, id` 升序
- 字段：`id, name, description, category, tech_stack, version, link, users, cover, sort`

## 4. 邮件订阅

前端：`src/components/subscribeBox/SubscribeBox.tsx`，服务：`src/services/SubscriptionService.ts`

`POST /subscriptions`，body `{ email, source? }`

- 返回 `{ "status": "pending" | "subscribed" }`
- `pending`：提示用户查收确认邮件；`subscribed`：提示订阅成功
- SMTP 未配置返回 `9008`，同邮箱 1 分钟限流 `1429`（已订阅用户不受限流影响）
- 确认 / 退订为后端 HTML 结果页：`GET /subscriptions/confirm?token=`、`GET /subscriptions/unsubscribe?token=`，token 有效期 24 小时

## 待确认

- D10：是否把现有 `resource` 数据导入新的收藏 / 媒体表，尚未确认；当前接口返回空数据时页面显示空状态。
