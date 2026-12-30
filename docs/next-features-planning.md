# 下一批功能规划：工单协作、知识闭环、专栏与阅读历史、个人工作台

- 状态：规划中（待后端评估与实现）
- 日期：2026-12-21
- 范围：本文档只定义服务端需要提供的数据与接口；前端页面、交互与 Service 接入由前端在接口就绪后完成。
- 关联代码：研发平台见 `src/services/RdPlatformService.ts`、`src/pages/rd-platform/`；内容社区见 `src/services/ArticleService.ts`、`src/pages/article/`；个人中心见 `src/pages/personal/`。

## 0. 优先级与顺序

| 优先级 | 功能 | 说明 | 依赖 |
| --- | --- | --- | --- |
| P0 | 1. 工单协作 | 工单评论、@提及、活动时间线、关注工单 | 无；复用现有通知与 WebSocket |
| P0 | 2. 知识闭环 | 文章 ↔ 工单 / PR 双向关联 | 无；可与 1 并行 |
| P1 | 3. 「待我处理」个人工作台 | 聚合待办、保存筛选视图 | 依赖 1 的提及数据；PR 审查项依赖现有 PR 同步数据 |
| P1 | 4. 专栏/系列 + 阅读历史 | 作者组织系列文章；记录用户阅读进度 | 无 |

建议实现顺序：**1 → 2 → 3 → 4**。1 和 2 可以并行；3 的“被提及”条目依赖 1 的 mentions 数据；4 彼此独立，可以最后做。

---

## 0.1 通用约定（所有新接口适用）

- **鉴权**：服务端 Session + HttpOnly `SESSIONID` Cookie，沿用现有鉴权；未登录返回业务码 `1101`。个人接口（`/users/me/*`）必须登录。
- **响应包络**：沿用后端现有格式 `{ "errno": 0, "msg": "ok", "used": 1.2, "data": ... }`；成功 `errno=0`。错误时 HTTP 状态码 + 现有业务码，不新增专用 errno，除非后端有统一约定。
- **JSON 命名**：请求与响应字段全部 `snake_case`。前端在 `src/services/` 映射为 camelCase。
- **分页**：所有列表接口统一使用 `page`（从 1 开始）和 `size`（1–100，默认 20），响应统一为：
  ```json
  { "list": [], "total": 0, "page": 1, "size": 20, "has_more": false }
  ```
- **时间**：所有时间字段为秒级 int64 UNIX 时间戳，字段名以 `_at` 结尾；`deadline` / `due_at` 沿用现有研发平台约定（若现有为毫秒时间戳或日期字符串，新字段统一为秒级 int64）。
- **ID**：全部为后端原始 ID（数字），不使用 hashids 或任何混淆。
- **组织范围**：研发平台数据（工单、PR 关联）均属于组织。写操作与读取工单相关内容必须校验“当前用户是组织成员/有对应访问权限”；权限不足返回 403。
- **删除**：评论、关联、系列使用软删除或物理删除由后端决定，但删除后相关列表、计数与通知链接不得出现悬空数据。
- **通知**：所有新通知走现有 `/notifications` 与统一会话 WebSocket 的 `notification` 通道，不新建 channel。通知 `type` 在现有基础上新增下文列出的值，并在 `Notification` 的 TS 类型中同步补齐。
- **兼容性**：新字段一律为新增，不修改既有接口的既有字段语义；既有接口可以增加新字段（见各节“既有接口扩展”）。

---

## 1. 工单协作（P0）

### 1.1 背景与目标

现在 `TicketDetail`（`src/pages/rd-platform/TicketDetail.tsx`）只能编辑字段：需求、缺陷、任务没有评论区，也看不到谁在什么时候改了什么，协作只能靠线下沟通。本节给三类工单补齐：

1. **评论**：Markdown 文本（前端复用文章评论的 Markdown 渲染）、可选回复某条评论、可选 @成员。
2. **@提及**：被提及的成员收到站内通知；只允许提及同组织成员。
3. **活动时间线**：自动记录工单创建、状态/负责人/优先级/截止时间等关键字段变化，展示“谁在何时改了什么”。
4. **关注工单**：用户可以关注/取消关注，工单有新评论时通知关注者（自己发的评论不通知自己）。

### 1.2 数据模型（建议）

```sql
-- 工单评论（ticket_type: requirement | bug | task）
ticket_comments (
  id          BIGINT PK,
  ticket_type VARCHAR(16) NOT NULL,
  ticket_id   BIGINT NOT NULL,
  org_id      BIGINT NOT NULL,
  author_id   BIGINT NOT NULL,
  content     TEXT NOT NULL,              -- Markdown，1–5000 字符
  reply_to_id BIGINT NULL,                -- 被回复的评论 id
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  deleted_at  BIGINT NULL,

  INDEX idx_ticket (ticket_type, ticket_id, created_at),
  INDEX idx_org_author (org_id, author_id)
);

-- 评论中 @ 到的用户（用于通知去重与渲染）
ticket_comment_mentions (
  comment_id BIGINT NOT NULL,
  user_id    BIGINT NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);

-- 工单字段变化时间线
ticket_activities (
  id          BIGINT PK,
  ticket_type VARCHAR(16) NOT NULL,
  ticket_id   BIGINT NOT NULL,
  org_id      BIGINT NOT NULL,
  actor_id    BIGINT NOT NULL,
  action      VARCHAR(32) NOT NULL,       -- created | status_changed | assignee_changed | priority_changed
                                          -- | severity_changed | deadline_changed | title_changed
                                          -- | description_changed | related_changed | category_changed
                                          -- | iteration_changed | deleted | restored
  field       VARCHAR(32) NULL,
  from_value  TEXT NULL,                  -- 用于展示的字符串快照，例如 "未分配"
  to_value    TEXT NULL,                  -- 例如 "陈屿"
  meta        JSON NULL,                  -- 机器可读值，如 { "from_assignee_id": 0, "to_assignee_id": 12 }
  created_at  BIGINT NOT NULL,

  INDEX idx_ticket (ticket_type, ticket_id, id DESC)
);

-- 工单关注者
ticket_watchers (
  ticket_type VARCHAR(16) NOT NULL,
  ticket_id   BIGINT NOT NULL,
  user_id     BIGINT NOT NULL,
  created_at  BIGINT NOT NULL,
  PRIMARY KEY (ticket_type, ticket_id, user_id),
  INDEX idx_user (user_id, created_at DESC)
);
```

自动关注规则：创建者、当前负责人、发表过评论的人自动成为关注者（创建/更新工单时写入；被指派后自动加入；评论时若已不是关注者则加入）。取消关注后，后续再评论或再次被指派可以重新加入。

### 1.3 接口

统一使用通用工单路径 `/api/v1/tickets/{ticket_type}/{ticket_id}`，其中 `ticket_type ∈ requirement | bug | task`。后端内部路由到 `requirements / bugs / tasks` 三张表即可。**如果后端更倾向复用现有资源路径**（`/requirements/{id}/comments` 等三套），也可接受，但数据结构必须与本文一致，并在联调前回复前端。

#### 1.3.1 评论列表

`GET /api/v1/tickets/{ticket_type}/{ticket_id}/comments?page=1&size=20`

- 鉴权：需登录且为工单所属组织的成员；否则 403。
- 排序：按 `created_at` 升序、`id` 升序（旧评论在前，便于楼层式阅读；也可以按后端现有文章评论的排序方式统一，但同一工单内必须稳定）。**推荐升序**，前端如需首屏定位最新一页可让后端支持 `order=asc|desc`，默认 `asc`。
- 响应 `data`：分页对象，`list` 元素如下：

```json
{
  "id": 1001,
  "ticket_type": "bug",
  "ticket_id": 42,
  "org_id": 3,
  "content": "复现步骤已确认，见 @陈屿 的排查记录",
  "author": { "id": 12, "name": "林墨", "avatar": "", "role": "member" },
  "reply_to": {
    "id": 998,
    "author": { "id": 7, "name": "陈屿", "avatar": "" },
    "content_excerpt": "这个在 Safari 下也能复现吗？"
  },
  "mentions": [{ "user_id": 7, "name": "陈屿" }],
  "created_at": 1766300000,
  "updated_at": 1766300000,
  "can_edit": true,
  "can_delete": true
}
```

- `reply_to` 为 `null` 表示顶层评论；`content_excerpt` 截断到 80 字符由后端处理。
- `can_edit` / `can_delete` 只有作者本人为 true；拥有组织管理权限的角色可额外 `can_delete=true`（按现有组织角色定义）。
- 回复只展示一层（被回复的评论若本身是回复，显示其父评论摘要）。

#### 1.3.2 发表评论

`POST /api/v1/tickets/{ticket_type}/{ticket_id}/comments`

请求 body（`application/json`）：

```json
{
  "content": "复现步骤已确认，见 @陈屿 的排查记录",
  "reply_to_id": 998,
  "mentioned_user_ids": [7]
}
```

- `content`：必填，去除首尾空白后 1–5000 字符；仅支持 Markdown 文本，不支持 HTML 直出。
- `reply_to_id`：可选；必须是同一工单下未删除的评论，否则 400/404。
- `mentioned_user_ids`：可选数组；**后端必须校验每个 id 都是该工单所属组织的成员**，非成员返回 400（或忽略非成员并返回校验失败列表，二选一，联调前确认；推荐 400）。
- 服务端负责：写入评论、写入 mentions 关联、把作者加入 watchers、写入通知、返回完整评论对象（同 1.3.1 单个元素）。`@` 的文本解析由前端完成并提交 id 列表，后端不做正则解析；`content` 中的 `@昵称` 文本保留原样。
- 限制：同一用户同一工单 10 秒内最多 5 条（可先不做，若不做在回复中说明）；空内容 400。
- 响应 `data`：评论对象；同时 **201/200** 均可，前端按 `errno === 0` 判断。

#### 1.3.3 编辑 / 删除评论

- `PATCH /api/v1/tickets/{ticket_type}/{ticket_id}/comments/{comment_id}`
  - 仅作者本人可编辑；body `{ "content": "..." }`；更新 `updated_at`；重新计算 mentions（并发送新增被提及用户的通知；已通知过的不重复发）。
  - 响应：更新后的评论对象；非作者 403。
- `DELETE /api/v1/tickets/{ticket_type}/{ticket_id}/comments/{comment_id}`
  - 作者本人或组织管理员可删除；软删除后列表不再返回（可保留“该评论已删除”占位由后端决定；v1 直接不返回）。
  - 已被回复的评论删除后，回复的 `reply_to` 返回 `null` 或精简的“已删除”对象，不能让前端崩溃。

#### 1.3.4 活动时间线

`GET /api/v1/tickets/{ticket_type}/{ticket_id}/activities?page=1&size=50`

- 排序：按 `id` 倒序（最新在前）。
- 响应 `data`：分页对象，`list` 元素：

```json
{
  "id": 5001,
  "ticket_type": "bug",
  "ticket_id": 42,
  "actor": { "id": 7, "name": "陈屿", "avatar": "" },
  "action": "status_changed",
  "field": "status",
  "from_value": "待处理",
  "to_value": "处理中",
  "meta": { "from_status": "new", "to_status": "processing" },
  "created_at": 1766300000
}
```

- 触发：在现有工单 `POST/PUT/DELETE` 接口成功后，由后端对比旧值自动写入；不要依赖前端额外报告变更。`created` 事件在创建时写入；`description_changed` 只记录发生变更，**不要求保存旧文本内容**（避免敏感信息与存储膨胀），`from_value` / `to_value` 可为 `null`。
- `from_value` / `to_value` 为**可直接展示的字符串**（负责人/创建人用姓名，空值用“未分配/无”的约定由后端固定返回中文或返回 `null` 由前端 i18n 兜底）。推荐：值本身可为 `null`，前端按字段 i18n 生成“未分配”等文案；`meta` 提供原始 id。联调前确认一种并保持稳定。
- 活动不包含评论本身；前端将评论与活动按 `created_at` 合并成一条时间线展示。
- `deleted` / `restored` 等事件只对后端支持的软删除/恢复流程写入；如果工单删除是硬删除，则相应记录不写。

#### 1.3.5 关注工单

- `POST /api/v1/tickets/{ticket_type}/{ticket_id}/watch` → 把当前用户加入 watchers，返回 `{ "is_watching": true, "watcher_count": 4 }`；幂等（已关注返回成功）。
- `DELETE /api/v1/tickets/{ticket_type}/{ticket_id}/watch` → 取消，返回 `{ "is_watching": false, "watcher_count": 3 }`；幂等。
- 列表/详情扩展：工单详情（现有 `GET /requirements/{id}` 等）增加：
  - `is_watching: boolean`（当前登录用户是否关注）
  - `watcher_count: number`
  - `comment_count: number`

#### 1.3.6 通知

新增通知类型（加入 `Notification.type`）：

| type | 接收人 | 触发 | 必须带字段 |
| --- | --- | --- | --- |
| `ticket_comment` | 工单关注者（除评论作者） | 新评论 | `ticket_type`、`ticket_id`、`comment_id`、`org_id`、`link` |
| `ticket_mention` | `mentioned_user_ids` 中的用户（除作者） | 评论中 @ 到 | 同上，`sender_id` 为评论作者 |
| `ticket_status_changed` | 工单关注者（除操作人） | 状态变化 | `ticket_type`、`ticket_id`、`org_id`、`link` |
| `ticket_assigned`（已有 `requirement_assigned` / `bug_assigned` / `task_assigned`，可复用或统一为新类型） | 新负责人 | 负责人变化 | 同上 |

- 去重：同一次评论/变更对同一个用户最多 1 条通知；被 @ 的用户只收 `ticket_mention`，不再重复收 `ticket_comment`。
- 自己评论/自己变更不通知自己。
- 通知点击后的跳转地址 `link` 例如 `/rd/bugs/42?comment=1001`，前端滚动并高亮该评论。
- 复用现有 WebSocket `notification` 通道实时推送，不需要新 channel。

### 1.4 权限与边界

- 读评论/活动/关注：组织成员；跨组织一律 403（不要用“未找到”掩盖越权，沿用现有研发平台错误处理即可）。
- 评论编辑：作者；评论删除：作者或组织管理员；关注：本人。
- 机器人或已退出组织的成员：不参与通知；评论仍保留作者快照。
- 被删除工单的评论列表返回 404 或空列表均可，前端会处理（联调前确认）。

### 1.5 验收标准

- [ ] 任何组织成员可在工单下发表/编辑/删除自己的评论，列表分页正确，`has_more` 准确。
- [ ] `reply_to_id` 正确回填 `reply_to` 摘要。
- [ ] @ 同组织成员能收到 `ticket_mention` 通知，被 @ 的非组织成员请求被拒绝。
- [ ] 创建工单、改状态、改负责人、改优先级、改截止时间后，活动时间线多出对应记录，操作人/旧值/新值正确。
- [ ] 关注者收到新评论通知，取消关注后不再收到；评论作者不收到自己的通知。
- [ ] 工单详情返回 `is_watching / watcher_count / comment_count`。
- [ ] 所有新列表支持 `page/size` 与 `has_more`，非法 `ticket_type` 返回 400。

---

## 2. 知识闭环（P0）

### 2.1 背景与目标

内容社区和研发平台目前彼此独立：工单只有一个 `relatedRequirement` 字段，文章、工单、GitHub PR 之间无法互相引用。本节提供通用的“内容关联”能力：

- 工单（需求/缺陷/任务）可关联：相关文章、相关 PR、其他工单。
- 文章页可展示：相关工单、相关文章（按当前访问者的可见性过滤）。
- 关联可添加、移除，可去重；目标被删除后关联自动失效。

### 2.2 数据模型（建议）

```sql
content_links (
  id           BIGINT PK,
  source_type  VARCHAR(16) NOT NULL,  -- article | requirement | bug | task
  source_id    BIGINT NOT NULL,
  target_type  VARCHAR(16) NOT NULL,  -- article | requirement | bug | task | pull_request
  target_id    BIGINT NOT NULL,       -- pull_request 时为目标 PR 的全局记录 id（见 2.3.3）
  org_id       BIGINT NULL,           -- 关联属于哪个组织；article↔article 为 NULL
  created_by   BIGINT NOT NULL,
  created_at   BIGINT NOT NULL,
  UNIQUE KEY uq_link (source_type, source_id, target_type, target_id),
  INDEX idx_source (source_type, source_id),
  INDEX idx_target (target_type, target_id)
);
```

约定：

- 工单侧关联必须带 `org_id`（取工单所属组织）；文章↔文章为 `NULL`。
- 关联是**无向**的：只需存一条记录，读取时做双向查询。前端添加 A→B 后，B 的页面也能看到 A（但仍按可见性过滤，见 2.4）。
- 关系类型两两可组合；v1 允许：`article ↔ requirement/bug/task`、`requirement/bug/task ↔ requirement/bug/task`、`article ↔ article`、`requirement/bug/task ↔ pull_request`、`article ↔ pull_request`（若后端 PR 数据不足以支持 article↔PR，可先不做该组合）。**不允许** `pull_request` 作为 `source_type` 发起关联（统一以文章或工单为 source 指向 PR）。
- 同类型/同 id 不能自关联（400）。

### 2.3 接口

#### 2.3.1 读取某个对象的关联

`GET /api/v1/links?item_type=article&item_id=123`

（`item_type` 可为 `article | requirement | bug | task`；也接受 `source_type`/`source_id` 别名，但只保留一种，联调前确认。推荐 `item_type` + `item_id`。）

响应 `data`（按类型分组，前端无需二次拼接）：

```json
{
  "articles": [
    { "link_id": 9001, "id": 456, "title": "React 19 表单迁移复盘", "summary": "…", "author_name": "陈屿", "created_at": 1766290000, "relation": "related" }
  ],
  "tickets": [
    { "link_id": 9002, "ticket_type": "bug", "id": 42, "title": "表单重复提交", "status": "processing", "status_label": "处理中", "priority": "high", "org_id": 3, "org_name": "前端体验组", "updated_at": 1766290000 }
  ],
  "pull_requests": [
    { "link_id": 9003, "id": 88, "repo_id": 12, "repo_full_name": "org/repo", "pr_number": 321, "title": "fix: 表单提交", "state": "open", "author": "陈屿", "url": "https://github.com/…" }
  ]
}
```

- **可见性过滤在服务端完成**（关键）：
  - 文章是公开内容，但工单一律只有组织成员可见。因此 `GET /links?item_type=article&...` 对未登录/非成员**不得返回工单的标题、状态等任何信息**，对应的 `tickets` 数组应为空（或仅返回 `{ "restricted": true, "count": 2 }`，推荐直接过滤不返回）。PR 关联同理需按 PR 所属组织的访问权限过滤。
  - 对工单/文章有权访问的登录用户，返回全部可见关联。文章↔文章对所有人可见。
- 排序：`tickets` 按 `updated_at` 倒序，`articles` 按 `created_at` 倒序，`pull_requests` 按 `updated_at` 倒序；v1 不分页（单个对象上限 50 条，超出由前端展示前 50 条 + 数量；后端可限制最多 50 条返回）。
- 每个分组头部的 `title`/`summary` 由后端返回，避免前端 N+1 请求。

#### 2.3.2 创建关联

`POST /api/v1/links`

```json
{
  "source_type": "bug",
  "source_id": 42,
  "target_type": "article",
  "target_id": 123,
  "org_id": 3
}
```

- 鉴权：登录；且对 source 有写权限——关联属于编辑行为，工单关联要求组织成员及以上，文章关联要求文章作者或管理员。
- 校验：source 与 target 必须存在且未删除；`ticket ↔ ticket` 必须属于同一组织（`org_id` 一致，否则 400）；不能自关联；`pull_request` 的 `target_id` 为目标 PR 记录 id；`org_id` 与工单所属组织不一致返回 400。
- 幂等：已存在相同关联时返回既有记录（200），不报错、不重复插入。
- 响应 `data`：`{ "id": 9001, ... }`（新或既有 link 对象）；401/403/404/400 按通用约定。

#### 2.3.3 PR 的识别

- 现有 PR 数据来自研发平台的 GitHub PR 同步（`RdPlatformService.getPrs`）。后端应保证每个 PR 有稳定的全局记录 `id`（若现有同步表以 `repo_id + pr_number` 为键，可返回 `{ "id": pr_record_id, "repo_id": …, "pr_number": … }`；`content_links.target_id` 存这个记录 id）。
- 若现有 PR 同步没有稳定的记录 id，可由后端在 `GET /links` 的 `pull_requests` 里返回 `repo_id + pr_number` 并以 `"{repo_id}:{pr_number}"` 作为 `target_id`；但 `target_id BIGINT` 需要改为字符串或增加 `target_key` 字段。**请后端评估后二选一，并在联调前确认**；推荐先给 PR 表补稳定 id，全站统一用该 id。

#### 2.3.4 删除关联

`DELETE /api/v1/links/{link_id}`

- 鉴权：登录；且对关联涉及的 source（或目标）有编辑权限——即工单关联要求组织成员，文章关联要求文章作者/管理员。无权 403；不存在 404。
- 响应：`errno: 0` 空 data 即可。
- 幂等：重复删除返回成功也可以接受。

#### 2.3.5 既有接口/页面需要的数据

- 文章详情（现有 `GET /articles/{id}`）：可选新增 `link_counts: { tickets: number, articles: number }`（仅统计当前访问者可见的关联，用于“相关问题 (2)”这样的入口角标）；不新增也可以，前端用 2.3.1 拉取。
- 工单详情：可选新增 `link_counts`，同理由前端按需拉取；v1 前端直接调用 `GET /links`。
- 关联记录本身不写通知（v1 不做“你被关联了”通知，避免噪音）；如后端愿意，可在后续版本加 `ticket_link_added`，本期不做。

### 2.4 权限与可见性（重点）

- 「文章详情页显示相关工单」是公开页面上的能力：**服务端返回前必须过滤**，非组织成员看不到工单标题、状态、组织名以外的一切信息。建议 `tickets` 数组为空。
- `articles` 组只返回已发布、未被删除的文章；草稿/审核中不返回。
- `pull_requests` 仅对 PR 所属组织的成员返回；无权限时数组为空。
- 未登录访问文章页：只返回 `articles`，`tickets` / `pull_requests` 为空。

### 2.5 验收标准

- [ ] 工单详情可添加/移除相关文章、相关工单、相关 PR，添加后对方页面（有权限时）也能看到。
- [ ] 重复添加同一关联不重复插入、不报错。
- [ ] 删除关联后两端都消失；目标被删除后关联不再出现在 `GET /links` 的结果中。
- [ ] 跨组织工单关联被拒绝；自关联被拒绝。
- [ ] 匿名/非组织成员访问文章页时，响应中不含任何工单标题、状态、组织信息（需有自动化/手工用例验证）。
- [ ] `GET /links` 的数据结构稳定，前端无需再按 id 逐个查详情。

---

## 3. 「待我处理」个人工作台 + 保存筛选视图（P1）

### 3.1 背景与目标

通知、我的工单（`/rd/my-tickets`）、待审 PR、被 @ 的评论分散在多个入口，用户每天要切好几个页面确认“现在轮到我做什么”。个人中心新增一个 **「待我处理」** 聚合视图，并把 RD 列表页的筛选条件保存下来复用。

### 3.2 数据模型（建议）

```sql
user_saved_views (
  id         BIGINT PK,
  user_id    BIGINT NOT NULL,
  scope      VARCHAR(24) NOT NULL,  -- requirements | bugs | tasks | articles | reviews
  name       VARCHAR(64) NOT NULL,
  query      JSON NOT NULL,         -- 前端筛选条件的原样 JSON（≤ 4 KB）
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE KEY uq_user_scope_name (user_id, scope, name),
  INDEX idx_user_scope (user_id, scope)
);
```

- `query` 对后端是不透明对象：后端只校验是合法 JSON、不为 null、序列化后 ≤ 4096 字节，不解析业务字段。每个 scope 最多 20 条视图；同名冲突返回 400（或覆盖，联调前确认，推荐 400）。
- 工作台数据不新建“待办表”，全部由现有数据实时聚合：工单表、评论/mentions（功能 1）、通知表、PR 同步表。

### 3.3 接口

#### 3.3.1 汇总

`GET /api/v1/users/me/workbench/summary?org_id=0`

- `org_id` 可选；`0` 或不传表示全部有权限的组织。
- 响应 `data`：

```json
{
  "assigned_tickets": 5,
  "pending_reviews": 2,
  "mentions": 3,
  "due_soon": 1,
  "generated_at": 1766300000
}
```

定义（必须与前端一致）：

- `assigned_tickets`：当前用户为 `assignee` 且状态**未结束**的工单数（需求：`new|developing|testing` 未结束；缺陷：`new|processing|reopened|verified` 中 `verified` 是否算未结束由后端/产品确认——**建议 `verified` 算未结束**；任务：`todo|doing`）。以三类工单状态枚举的“完成/关闭”为准：`done|closed` 为结束，其余算未结束。
- `pending_reviews`：当前用户被请求审查且仍为 open 的 PR 数。**取决于现有 PR 同步是否已保存 GitHub 的 `requested_reviewers`**。若没有该数据，本字段返回 0，并且 `/workbench/items?type=review` 返回空列表，并在实现说明中注明；前端不因此阻塞。
- `mentions`：当前用户尚未读的 `ticket_mention` 通知数（功能 1 上线后可用；否则返回 0）。
- `due_soon`：分配给当前用户、未结束且 `deadline` 在 **未来 7 天内（含已逾期）** 的工单数。
- 所有数字只统计当前用户有权访问的组织数据。

#### 3.3.2 明细列表

`GET /api/v1/users/me/workbench/items?type=assigned|review|mention|due_soon&page=1&size=20&org_id=0`

- 统一的分页对象。`list` 元素（不同 type 用同一结构，`item_type` 区分）：

```json
{
  "item_type": "ticket",
  "ticket_type": "bug",
  "id": 42,
  "title": "Safari 下表单重复提交",
  "org_id": 3,
  "org_name": "前端体验组",
  "priority": "high",
  "status": "processing",
  "status_label": "处理中",
  "due_at": 1766900000,
  "updated_at": 1766300000,
  "link": "/rd/bugs/42"
}
```

- `assigned`：按 `updated_at` 倒序（或 `deadline` 升序优先，推荐 `updated_at` 倒序）；只返回未结束工单。
- `due_soon`：`due_at` 升序（最紧急在前），包含已逾期。
- `mention`：尚未读的提及（来源是通知表或 mentions 表）；`list` 元素带通知 id，点击后标记已读并跳转评论；`link` 带 `?comment=<id>`。
- `review`：按 `updated_at` 倒序；无 reviewer 数据时为空。
- 首页工作台的 v1 前端可能只展示汇总数字 + 前 5 条 `assigned`，其余 type 的列表按需展示；接口仍需全部支持。

#### 3.3.3 保存的筛选视图（CRUD）

- `GET /api/v1/users/me/saved-views?scope=requirements` → `data: { list: SavedView[] }`（不分页；按 `is_default` 倒序、`updated_at` 倒序）。`scope` 必填；非法 scope 400。
- `POST /api/v1/users/me/saved-views` body：

```json
{
  "scope": "bugs",
  "name": "我负责的 P0 未关闭缺陷",
  "query": { "org_id": 3, "status": "new", "priority": "high", "assignee": "me" },
  "is_default": false
}
```

  - `name` 1–40 字符（去除首尾空白）；同用户同 scope 下唯一；→ 返回创建的 `SavedView`（含 id、时间戳）。
  - `is_default=true` 时把同 scope 下其他视图的 `is_default` 置为 false（唯一默认）；`scope` 必须属于上方 5 个之一。
  - 每个 scope 最多 20 条，超出返回 400。
- `PATCH /api/v1/users/me/saved-views/{id}`：可改 `name`、`query`、`is_default`；只能改自己的视图，否则 403/404。
- `DELETE /api/v1/users/me/saved-views/{id}`：删除自己的；幂等。
- `SavedView` 结构：`{ "id": 1, "scope": "bugs", "name": "…", "query": {…}, "is_default": false, "created_at": 1766300000, "updated_at": 1766300000 }`。
- 列表页行为（前端实现，后端只存）：每个 RD 列表页/文章后台列表的筛选区展示“视图”下拉，可应用、另存为、设为默认、重命名、删除；默认视图在用户未手动改筛选时自动应用。**v1 不做组织共享视图。**

### 3.4 权限与边界

- 所有接口仅本人数据；登录失效 1101。
- `org_id` 过滤时忽略用户无权访问的组织；若只传了一个无权组织，返回空结果而不是 403（推荐，避免暴露组织存在性）；也可 403，联调前确认，需保持一致。
- 保存视图只影响本人在前端展示的筛选，不参与权限校验；后端不得把 `query` 直接拼进 SQL。

### 3.5 验收标准

- [ ] `summary` 的 4 个计数与对应明细列表（`total`）一致，`org_id` 过滤正确。
- [ ] 被分配工单状态改为 done/closed 后不再出现在 `assigned` / `due_soon`。
- [ ] 被 @ 之后 `mentions` 增加，点击通知/明细后已读并减少；无 mentions 数据时返回 0。
- [ ] `has_more` 正确；三类工单的状态枚举判断与文档一致。
- [ ] 保存视图支持增删改查、默认视图唯一、非法 scope/超限/重名有明确错误响应。

---

## 4. 专栏/系列 + 阅读历史（P1）

### 4.1 背景与目标

内容社区已有书签、稍后读、邮件订阅，但没有「专栏/系列」和「阅读历史」：

- **专栏/系列**：作者把分散的文章组织成有章节顺序的系列（例如《React 19 实战笔记》），读者可以查看目录、订阅系列、按顺序阅读并看到进度。
- **阅读历史**：登录用户阅读文章时上报进度，个人中心可查看“最近阅读”、从上次位置继续，以及按时间清理。

### 4.2 数据模型（建议）

```sql
article_series (
  id          BIGINT PK,
  author_id   BIGINT NOT NULL,
  title       VARCHAR(80) NOT NULL,
  description VARCHAR(500) NULL,
  cover       VARCHAR(255) NULL,          -- 可空；可为空时前端用主题渐变兜底
  is_public   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  INDEX idx_author (author_id, updated_at DESC)
);

article_series_items (
  series_id  BIGINT NOT NULL,
  article_id BIGINT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  added_at   BIGINT NOT NULL,
  PRIMARY KEY (series_id, article_id),
  INDEX idx_article (article_id)
);

series_subscriptions (
  series_id  BIGINT NOT NULL,
  user_id    BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (series_id, user_id),
  INDEX idx_user (user_id)
);

reading_history (
  user_id     BIGINT NOT NULL,
  article_id  BIGINT NOT NULL,
  progress    TINYINT NOT NULL DEFAULT 0,   -- 0–100 整数百分比
  is_finished BOOLEAN NOT NULL DEFAULT FALSE,
  first_read_at BIGINT NOT NULL,
  updated_at  BIGINT NOT NULL,
  PRIMARY KEY (user_id, article_id),
  INDEX idx_user_updated (user_id, updated_at DESC)
);
```

- 一篇文章可属于多个系列，但同一系列内不重复；只能把**自己已发布**的文章加入系列（管理员能否代为管理、是否允许文章被他人加入系列由后端定，建议 v1 仅作者本人）。
- 系列内文章排序由前端提交完整顺序数组，后端整表重排（`sort_order` 从 0 递增）。
- 阅读历史每个用户最多保留最近 1000 条（超出时后端可清理最旧记录）；不记录滚动像素，只存百分比。

### 4.3 接口

#### 4.3.1 系列（公开读）

- `GET /api/v1/series/{id}` → 系列详情 + 目录：

```json
{
  "id": 5,
  "author": { "id": 12, "name": "陈屿", "avatar": "" },
  "title": "React 19 实战笔记",
  "description": "…",
  "cover": "",
  "is_public": true,
  "article_count": 8,
  "subscriber_count": 128,
  "is_subscribed": false,
  "my_progress": { "read_count": 3, "percent": 38 },
  "created_at": 1766300000,
  "updated_at": 1766300000,
  "articles": [
    {
      "id": 101,
      "title": "迁移前的准备",
      "summary": "…",
      "read_minutes": 8,
      "is_free": true,
      "read": true,
      "sort_order": 0,
      "published_at": 1766280000
    }
  ]
}
```

  - `is_subscribed`、`read`、`my_progress` 依据当前登录用户计算；未登录时 `is_subscribed=false`、`read=false`、`my_progress=null`。
  - 目录只返回已发布文章；草稿/审核中不返回且不计入 `article_count`。系列为私有（`is_public=false`）时仅作者本人可见，其他人 404/403。
  - `read_minutes` 若后端无字数统计可先返回 `null`；`is_free` 若没有付费机制可恒为 `true`（v1 不做付费，可省略该字段）。
- `GET /api/v1/series?author_id=&page=&size=` → 某作者（或不传 author_id 时为全站公开系列）的分页列表；`list` 元素为系列摘要：`id, title, description, cover, author, article_count, subscriber_count, updated_at`。
- `GET /api/v1/articles/{id}`（既有）增加可选字段 `series`: `[{ "id": 5, "title": "React 19 实战笔记", "sort_order": 2, "total": 8 }]`（只包含公开系列且当前文章在目录中）；不增加也可以，前端用文章页的另一个接口查。**推荐增加**，便于文章页显示“本文属于《…》系列 第 2/8 篇”。若后端不改文章详情接口，可新增 `GET /api/v1/articles/{id}/series` 返回同样结构，请联调前确认采用哪种。

#### 4.3.2 系列（作者写）

- `POST /api/v1/series` body `{ "title": "…", "description": "…", "cover": "", "is_public": true }`；`title` 1–80 字符必填；→ 返回系列详情（空目录）。
- `PATCH /api/v1/series/{id}`：可改 `title / description / cover / is_public`；仅作者本人。
- `DELETE /api/v1/series/{id}`：仅作者本人；删除后订阅关系、目录一并清理（是否保留文章不影响）。
- `PUT /api/v1/series/{id}/articles` body `{ "article_ids": [101, 102, 103] }`：完整目录顺序，整表替换；必须全部为作者本人已发布的文章，重复 id 去重或 400；最多 200 篇。仅作者本人。
- 说明：添加/移除文章统一用这个 PUT（前端先取当前目录再改数组提交）；不单独提供 item 接口。
- 系列编辑器 UI 前置条件：以上接口后端就绪后，前端在文章编辑页/个人中心增加「管理专栏」入口。

#### 4.3.3 订阅系列

- `POST /api/v1/series/{id}/subscription` → 订阅，幂等；返回 `{ "is_subscribed": true, "subscriber_count": 128 }`。
- `DELETE /api/v1/series/{id}/subscription` → 取消，幂等；返回 `{ "is_subscribed": false, "subscriber_count": 127 }`。
- 登录才能订阅；未登录 401/1101。可订阅自己的系列（允许，幂等）。
- `GET /api/v1/users/me/series?page=&size=` → 我订阅的系列分页列表（结构同系列摘要 + `is_subscribed: true`）；用于个人中心。
- 系列有新文章加入时，是否通知订阅者：**v1 不做**（可作为后续版本 `series_article_added` 通知，避免频繁改动目录造成刷屏）。

#### 4.3.4 阅读历史

上报（登录用户，静默失败不影响阅读）：

`PUT /api/v1/articles/{id}/reading-progress`

```json
{ "progress": 68 }
```

- `progress`：0–100 整数；前端在滚动时按节流（约 5 秒一次、页面隐藏/离开时再上报一次）提交；服务端 upsert `(user_id, article_id)`，`progress = 本次值`，但**已完成（is_finished=true）的文章不被更低的进度覆盖**（保留已完成状态，`progress` 可保留 100 或按最后值由后端决定——建议已完成后不再更新 progress，保持 100）。
- `progress` 达到 95 及以上视为读完，`is_finished=true`。发布时间/更新：`first_read_at` 首次写入，`updated_at` 每次上报更新（已读完的文章不再上报时，`updated_at` 保持不变）。
- 未登录：返回 1101；前端在未登录时不调用。
- 响应：`{ "progress": 68, "is_finished": false, "updated_at": 1766300000 }`。

读取：

- `GET /api/v1/users/me/reading-history?page=1&size=20` → 分页，按 `updated_at` 倒序：

```json
{
  "list": [
    {
      "article": { "id": 101, "title": "…", "summary": "…", "author": "陈屿", "cover": "", "category": "前端", "tags": ["React"] },
      "progress": 68,
      "is_finished": false,
      "first_read_at": 1766200000,
      "updated_at": 1766300000
    }
  ],
  "total": 12, "page": 1, "size": 20, "has_more": false
}
```

  - 文章若已删除/未发布，历史记录要么删除要么过滤（推荐过滤不返回）；`article` 为文章摘要对象，字段与文章列表接口保持一致（可复用现有 ArticleDto 的精简版，但必须包含 title、id、summary、author、cover、category、tags）。
- `DELETE /api/v1/users/me/reading-history/{article_id}` → 删除单条；幂等（不存在也返回成功也可接受，推荐 200）。
- `DELETE /api/v1/users/me/reading-history` → 清空当前用户全部记录。
- `GET /api/v1/users/me/reading-stats`（可选，后置）：返回本周阅读篇数、累计篇数、连续天数；**v1 可以不做**，前端先不展示统计卡片。

#### 4.3.5 首页/个人中心的展示（前端实现，供后端理解数据用途）

- 个人中心新增 tab「阅读历史」：`GET /users/me/reading-history` 分页列表 + 清空/删除；继续阅读跳转到文章并恢复进度（前端按 progress 恢复滚动位置，后端无需存像素）。
- 首页可选加「继续阅读」卡片；v1 仅个人中心。
- 文章详情页加载时调用上报接口（登录态）；登录失效不影响文章阅读。

### 4.4 权限与边界

- 系列写操作（增删改、调整目录）仅作者本人；管理员后台是否需要系列管理 v1 不做。
- 公开系列任何人可读（包括未登录）；私有系列仅作者。
- 订阅/历史仅本人可读写；不能查询他人的阅读历史。
- 级联：删除文章时，从系列目录中移除并减少计数；删除系列不删除文章；取消订阅后计数实时准确（需在同一事务维护或查询时实时统计）。
- `progress` 参数越界返回 400。

### 4.5 验收标准

- [ ] 作者可创建/修改/删除系列并调整文章顺序，公开系列可被任何人查看目录。
- [ ] 目录只包含已发布文章且顺序与 `article_ids` 一致；删除/下架文章后目录同步更新。
- [ ] 订阅/取消订阅幂等，`subscriber_count` 与 `is_subscribed` 正确。
- [ ] 文章页能获知所属公开系列信息（通过文章详情新字段或新接口，二选一）。
- [ ] 进度上报 0–100 校验、已完成不回退、重复上报幂等；阅读历史按 `updated_at` 倒序分页，删除/清空生效。
- [ ] 未登录上报返回 1101 且前端静默忽略；私有系列对他人不可见。

---

## 5. 联调前需要后端确认的问题

1. 工单评论路径采用通用 `/tickets/{ticket_type}/{ticket_id}/comments` 还是复用三套 `/requirements|bugs|tasks/{id}/comments`？
2. 评论 `@` 非组织成员：返回 400 还是忽略并在响应中提示？
3. 活动时间线的 `from_value / to_value` 是否由后端返回展示字符串（推荐），还是只返回枚举值与 id 由前端 i18n？
4. 工单删除是硬删除还是软删除（决定活动里是否需要 deleted 事件）？
5. PR 关联的 `target_id`：是否已有稳定的 PR 记录 id，还是用 `repo_id:pr_number` 字符串？
6. PR 同步是否已保存 `requested_reviewers`（决定工作台 `pending_reviews` 是否可用，没有则返回 0）？
7. `GET /links` 对匿名/非成员访问文章页时，`tickets` 返回空数组（推荐）还是带 `restricted` 计数？
8. 文章详情是否直接新增 `series` 字段（推荐），还是新增 `GET /articles/{id}/series`？
9. 工作台 `org_id` 传入无权组织：返回空结果（推荐）还是 403？
10. 保存视图重名：返回 400（推荐）还是覆盖？
11. 系列封面是否第一期支持（`cover` 可空，前端有兜底渐变）；`read_minutes` / `is_free` 是否由后端提供（没有就返回 null / true，或前端隐藏）。

## 6. 本次不做的内容（避免范围扩大）

- 工单评论附件 / 图片上传、评论点赞、@全体成员。
- 关联通知（“你被关联了”）。
- 组织共享筛选视图、工作台自定义卡片与拖拽排序。
- 系列付费/试读、系列新文章通知、管理员系列管理后台。
- 阅读历史统计（本周篇数/连续天数）与跨设备实时同步（服务端存储天然多端一致，v1 不要求实时推送）。
- AI 辅助分流、相似工单推荐（后续版本另议）。
