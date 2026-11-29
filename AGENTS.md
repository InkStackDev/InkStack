# AGENTS.md

本项目为 React 19 + TypeScript + Vite 文章社区前端，使用 CSS Modules 样式方案，拥有完整的自定义 UI 组件库。

## 开发原则

### 1. 组件优先复用
实现任何 UI 时，**必须优先使用 `src/components/` 下已封装的自定义组件**，禁止使用 antd 原生组件或手写原生 HTML 元素替代。完整组件清单和使用指南见 `.claude/skills/use-existing-components/SKILL.md`。

### 2. 数据存储：内存优先
- **认证状态**由服务端 Session + HttpOnly `SESSIONID` Cookie 管理，前端不读取、不保存 token
- **敏感数据**（用户信息、权限标识）必须使用内存存储，**禁止**使用 `localStorage`/`sessionStorage`，防止用户篡改
- **非敏感配置**（主题偏好、布局宽度）方可例外使用 `localStorage`
- 参考：`src/contexts/AuthContext.tsx` 的内存用户态 vs `ThemeContext`（localStorage 例外）

### 3. 组件开发流程
```
编写测试页面(src/sample/) → 路由 DEV 挂载 → 用户浏览器确认 → 集成业务界面 → npm run build → npm run format
```

### 4. 代码收尾
每次修改完成后必须执行：
```bash
npm run build   # tsc -b + vite build，修复所有错误
npm run format  # Prettier 格式化
```

### 5. 代码风格
- **文件命名**：`src/` 下所有 `.ts`/`.tsx` 文件使用 **PascalCase**（如 `ArticleList.tsx`、`Features.ts`），模块入口文件例外使用 `index.ts`
- **URL 标识**：路由与查询参数直接使用后端返回的原始 ID，禁止 hashids、salt 或任何前端 ID 混淆；读取 `:id` 时统一用 `src/utils/RouteId.ts` 的 `parseRouteId` 校验。
- **if 语句**：即使只有一行也**必须使用大括号**，禁止省略：
  ```typescript
  // ✗ 错误
  if (condition) doSomething();

  // ✓ 正确
  if (condition) {
      doSomething();
  }
  ```

## HTTP JSON 字段规范

- 与后端交互的所有 HTTP 请求/响应 JSON 字段统一使用 `snake_case`。
- 前端在 `src/services/` 层负责 `snake_case -> camelCase` 映射；组件、状态和内部类型继续使用 camelCase。
- 禁止在 `URLSearchParams.append`、Axios `params`、请求 body 中直接发送 camelCase 字段。
- 例外：WebAuthn 标准字段（如 `clientDataJSON`、`attestationObject`、`rawId`）按协议规范保留 camelCase。
- 外部服务（如 `/upload/*` 分块上传、Agent Gateway）若不在本仓库维护，按其实际接口约定处理。

## 项目架构要点

- **Provider 嵌套顺序**：BrowserRouter → Theme → Auth → LayoutWidth → SiteSettings → Message → Confirm
- **Session 认证**：服务端设置 HttpOnly `SESSIONID`，Axios 统一 `withCredentials: true`，不再附加 Bearer header
- **登录方式**：密码 + TOTP、Passkey（WebAuthn）、邮箱验证码恢复；登录后统一通过 `/user/info` 恢复用户态
- **WebSocket**：统一会话单例 `sessionWS`（`/ws/v1/session`），生命周期绑定 AuthContext（登录连/登出断），握手依赖同源 Cookie，支持自动重连；通知、在线人数和私信按 `channel` 分发
- **路由**：`/auth` 和 `/admin/*` 免维护模式守卫，其余路由受 `MaintenanceGuard` 保护
- **样式**：CSS Modules + CSS 自定义属性（`data-theme` 驱动明暗主题，`data-width-mode` 驱动页面宽度）
- **HTTP**：`src/infra/Http.ts` 封装，拦截器做了完整的中文业务状态码映射
